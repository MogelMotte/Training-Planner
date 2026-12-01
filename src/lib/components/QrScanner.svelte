<script lang="ts">
	import { onMount } from 'svelte';
	import { X } from '@lucide/svelte';

	/**
	 * QR-Code mit der Kamera scannen. Nutzt die eingebaute Erkennung (BarcodeDetector, z. B. Chrome
	 * auf Android) und sonst jsQR (z. B. Safari auf iPhone/iPad).
	 */
	let { onResult, onClose }: { onResult: (text: string) => void; onClose: () => void } = $props();

	let video = $state<HTMLVideoElement | null>(null);
	let error = $state<string | null>(null);

	interface Detector {
		detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
	}

	onMount(() => {
		let stream: MediaStream | null = null;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const canvas = document.createElement('canvas');
		const ctx = canvas.getContext('2d', { willReadFrequently: true });

		void (async () => {
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					audio: false,
					video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
				});
			} catch (err) {
				const name = err instanceof DOMException ? err.name : '';
				error =
					name === 'NotAllowedError'
						? 'Kamera-Zugriff verweigert. Bitte in den Einstellungen erlauben – oder den QR-Code mit der Kamera-App scannen.'
						: 'Kamera konnte nicht gestartet werden. Scanne den QR-Code mit der Kamera-App.';
				return;
			}
			if (stopped || !video) return stream.getTracks().forEach((t) => t.stop());
			video.srcObject = stream;
			await video.play().catch(() => {});

			let detector: Detector | null = null;
			const BD = (
				globalThis as {
					BarcodeDetector?: new (o: { formats: string[] }) => Detector;
				}
			).BarcodeDetector;
			if (BD)
				try {
					detector = new BD({ formats: ['qr_code'] });
				} catch {
					detector = null;
				}
			const { default: jsQR } = detector ? { default: null } : await import('jsqr');

			const scan = async () => {
				if (stopped || !video) return;
				if (video.readyState >= 2 && video.videoWidth) {
					let text: string | null = null;
					try {
						if (detector) text = (await detector.detect(video))[0]?.rawValue ?? null;
						else if (jsQR && ctx) {
							// verkleinert scannen – reicht für QR-Codes und spart Akku
							const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
							canvas.width = Math.round(video.videoWidth * scale);
							canvas.height = Math.round(video.videoHeight * scale);
							ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
							const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
							text = jsQR(img.data, img.width, img.height)?.data ?? null;
						}
					} catch {
						text = null;
					}
					if (text) {
						stopped = true;
						onResult(text);
						return;
					}
				}
				timer = setTimeout(() => void scan(), 200);
			};
			void scan();
		})();

		return () => {
			stopped = true;
			if (timer) clearTimeout(timer);
			stream?.getTracks().forEach((t) => t.stop());
		};
	});
</script>

<div class="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-label="QR-Code scannen">
	<div class="relative flex-1 overflow-hidden">
		<video bind:this={video} class="h-full w-full object-cover" muted playsinline></video>
		<!-- Sucher -->
		<div class="pointer-events-none absolute inset-0 grid place-items-center">
			<div
				class="aspect-square w-[70vmin] rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
			></div>
		</div>
		<p
			class="absolute inset-x-0 top-0 pt-safe text-center text-sm font-semibold text-white drop-shadow"
		>
			<span class="mt-4 inline-block">QR-Code der Kamera-Station ins Feld halten</span>
		</p>
		{#if error}
			<div class="absolute inset-0 grid place-items-center p-6">
				<p class="rounded-2xl bg-black/80 p-4 text-center text-sm text-white">{error}</p>
			</div>
		{/if}
	</div>
	<div class="flex justify-center bg-black p-4 pb-safe">
		<button
			class="flex items-center gap-2 rounded-full bg-white/15 px-6 py-3 font-semibold text-white"
			onclick={onClose}
		>
			<X class="size-5" /> Schließen
		</button>
	</div>
</div>
