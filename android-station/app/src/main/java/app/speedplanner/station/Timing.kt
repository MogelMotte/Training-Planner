package app.speedplanner.station

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.util.UUID

/**
 * Bluetooth-Verbindung zur ScStw-Zeitmessung – ausschließlich als passiver Beobachter.
 *
 * Gelesen bzw. abonniert werden nur RaceFullState und SystemInfo. Die Command- und
 * Settings-Characteristics werden nie angefasst: die Station steuert die Zeitmessung nicht.
 * (Das Einschalten der Benachrichtigungen ist ein Schreibzugriff auf den Standard-Deskriptor
 * 0x2902 von RaceFullState – das ändert nichts an der Zeitmessung.)
 */
@SuppressLint("MissingPermission") // Berechtigungen fragt MainActivity vorher ab
class TimingConnection(
    private val context: Context,
    private val listener: Listener
) {
    interface Listener {
        fun onSnapshot(s: RaceSnapshot)
        fun onStatus(status: Status, name: String?, error: String?)
        fun onDeviceFound(device: BluetoothDevice, name: String)
        /** Verbindung abgerissen (laufende Aufnahme: Zustände können fehlen) */
        fun onLost()
    }

    enum class Status { GETRENNT, SUCHE, VERBINDE, VERBUNDEN, NEU_VERBINDEN }

    data class Info(val id: String, val name: String)

    private val main = Handler(Looper.getMainLooper())
    private val adapter = (context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
    private var gatt: BluetoothGatt? = null
    private var device: BluetoothDevice? = null
    private var wanted = false
    private var retry = 0
    var info: Info? = null
        private set
    var status = Status.GETRENNT
        private set

    private val serviceUuid = UUID.fromString(ScStw.SERVICE)
    private val raceUuid = UUID.fromString(ScStw.RACE_STATE)
    private val sysUuid = UUID.fromString(ScStw.SYSTEM_INFO)
    private val cccdUuid = UUID.fromString(ScStw.CCCD)

    val available get() = adapter != null
    val enabled get() = adapter?.isEnabled == true

    private fun set(s: Status, error: String? = null) {
        status = s
        main.post { listener.onStatus(s, info?.name ?: device?.name, error) }
    }

    // --- Suchen ------------------------------------------------------------------------

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val name = result.scanRecord?.deviceName ?: result.device.name ?: return
            val hasService = result.scanRecord?.serviceUuids?.any { it.uuid == serviceUuid } == true
            if (hasService || name.startsWith(ScStw.DEVICE_NAME))
                main.post { listener.onDeviceFound(result.device, name) }
        }

        override fun onScanFailed(errorCode: Int) {
            set(Status.GETRENNT, "Bluetooth-Suche fehlgeschlagen ($errorCode).")
        }
    }

    fun startScan() {
        val scanner = adapter?.bluetoothLeScanner ?: return set(Status.GETRENNT, "Bluetooth ist aus.")
        set(Status.SUCHE)
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        // ohne Filter suchen (manche Anlagen senden die Service-ID nicht im Werbepaket) – gefiltert wird oben
        try {
            scanner.startScan(emptyList<ScanFilter>(), settings, scanCallback)
        } catch (e: SecurityException) {
            return set(Status.GETRENNT, "Bluetooth ist nicht erlaubt (App-Berechtigungen).")
        }
        main.postDelayed({ stopScan() }, 12_000)
    }

    fun stopScan() {
        try {
            adapter?.bluetoothLeScanner?.stopScan(scanCallback)
        } catch (_: Exception) {
        }
        if (status == Status.SUCHE) set(Status.GETRENNT)
    }

    // --- Verbinden ---------------------------------------------------------------------

    fun connect(d: BluetoothDevice) {
        stopScan()
        disconnect()
        device = d
        wanted = true
        retry = 0
        open()
    }

    /** Zuletzt benutzte Anlage wieder verbinden (Adresse gespeichert) */
    fun connectAddress(address: String) {
        val d = try {
            adapter?.getRemoteDevice(address)
        } catch (_: Exception) {
            null
        } ?: return
        connect(d)
    }

    private fun open() {
        val d = device ?: return
        if (!wanted) return
        set(if (retry > 0) Status.NEU_VERBINDEN else Status.VERBINDE)
        try {
            gatt?.close()
            gatt = d.connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE)
        } catch (e: SecurityException) {
            wanted = false
            set(Status.GETRENNT, "Bluetooth ist nicht erlaubt (App-Berechtigungen).")
        }
    }

    private fun scheduleRetry() {
        if (!wanted) return
        val delay = minOf(15_000L, 1000L shl minOf(retry, 4))
        retry++
        set(Status.NEU_VERBINDEN)
        main.postDelayed({ open() }, delay)
    }

    fun disconnect() {
        wanted = false
        main.removeCallbacksAndMessages(null)
        gatt?.let {
            try {
                it.disconnect()
                it.close()
            } catch (_: Exception) {
            }
        }
        gatt = null
        set(Status.GETRENNT)
    }

    val address get() = device?.address

    // --- GATT-Ablauf: MTU → Dienste → SystemInfo lesen → Benachrichtigungen → Zustand lesen ---

    private val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                // große Nachrichten (beide Bahnen) passen sonst nicht in ein Paket
                if (!g.requestMtu(247)) g.discoverServices()
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                g.close()
                if (gatt == g) gatt = null
                main.post { listener.onLost() }
                scheduleRetry()
            }
        }

        override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) {
            g.discoverServices()
        }

        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            val service = g.getService(serviceUuid)
            if (service == null) {
                set(Status.GETRENNT, "Das Gerät ist keine ScStw-Zeitmessung.")
                wanted = false
                g.disconnect()
                return
            }
            val sys = service.getCharacteristic(sysUuid)
            if (sys == null || !g.readCharacteristic(sys)) subscribe(g)
        }

        @Deprecated("Android < 13")
        override fun onCharacteristicRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) {
            if (Build.VERSION.SDK_INT < 33) {
                @Suppress("DEPRECATION")
                val v: ByteArray? = c.value
                handleRead(g, c, v ?: ByteArray(0))
            }
        }

        override fun onCharacteristicRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray, status: Int) {
            handleRead(g, c, value)
        }

        @Deprecated("Android < 13")
        override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic) {
            if (Build.VERSION.SDK_INT < 33) {
                @Suppress("DEPRECATION")
                val v: ByteArray? = c.value
                handleValue(v ?: ByteArray(0))
            }
        }

        override fun onCharacteristicChanged(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) {
            handleValue(value)
        }

        override fun onDescriptorWrite(g: BluetoothGatt, d: BluetoothGattDescriptor, status: Int) {
            // Benachrichtigungen aktiv → aktuellen Zustand einmal lesen
            g.getService(serviceUuid)?.getCharacteristic(raceUuid)?.let { g.readCharacteristic(it) }
            retry = 0
            set(Status.VERBUNDEN)
        }
    }

    private fun handleRead(g: BluetoothGatt, c: BluetoothGattCharacteristic, value: ByteArray) {
        when (c.uuid) {
            sysUuid -> {
                info = try {
                    val s = decodeSystemInfo(value)
                    Info(
                        id = s.publicKeyDigests.firstOrNull()?.takeIf { it.isNotBlank() }
                            ?: s.sha256.takeIf { it.isNotBlank() }
                            ?: "${s.name}@${device?.address}",
                        name = s.name.ifBlank { device?.name ?: ScStw.DEVICE_NAME }
                    )
                } catch (_: Exception) {
                    Info("device:${device?.address}", device?.name ?: ScStw.DEVICE_NAME)
                }
                subscribe(g)
            }
            raceUuid -> handleValue(value)
        }
    }

    private fun handleValue(value: ByteArray) {
        val snapshot = try {
            decodeRaceFullState(value)
        } catch (_: Exception) {
            return // kaputte Nachricht – die nächste kommt
        }
        main.post { listener.onSnapshot(snapshot) }
    }

    private fun subscribe(g: BluetoothGatt) {
        if (info == null) info = Info("device:${device?.address}", device?.name ?: ScStw.DEVICE_NAME)
        val c = g.getService(serviceUuid)?.getCharacteristic(raceUuid)
        if (c == null) {
            set(Status.GETRENNT, "Rennzustand nicht gefunden.")
            return
        }
        g.setCharacteristicNotification(c, true)
        val d = c.getDescriptor(cccdUuid)
        if (d == null) {
            g.readCharacteristic(c)
            set(Status.VERBUNDEN)
            return
        }
        if (Build.VERSION.SDK_INT >= 33) {
            g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
        } else {
            @Suppress("DEPRECATION")
            d.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
            @Suppress("DEPRECATION")
            g.writeDescriptor(d)
        }
    }
}
