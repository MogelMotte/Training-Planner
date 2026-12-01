plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Signatur: fester Schlüssel aus GitHub-Secrets (damit Updates sich installieren lassen),
// sonst der Debug-Schlüssel des Build-Rechners.
val keystorePath: String? = System.getenv("STATION_KEYSTORE_PATH")

android {
    namespace = "app.speedplanner.station"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.speedplanner.station"
        minSdk = 26
        targetSdk = 34
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = "1.0.${System.getenv("VERSION_CODE") ?: "1"}"
        buildConfigField(
            "String",
            "DEFAULT_SERVER",
            "\"https://training-planner.andrinzedler.workers.dev\""
        )
    }

    signingConfigs {
        if (keystorePath != null) {
            create("station") {
                storeFile = file(keystorePath)
                storePassword = System.getenv("STATION_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("STATION_KEY_ALIAS") ?: "station"
                keyPassword = System.getenv("STATION_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig =
                if (keystorePath != null) signingConfigs.getByName("station")
                else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    val camerax = "1.3.4"
    implementation(platform("androidx.compose:compose-bom:2024.09.02"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.6")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.6")
    implementation("androidx.camera:camera-core:$camerax")
    implementation("androidx.camera:camera-camera2:$camerax")
    implementation("androidx.camera:camera-lifecycle:$camerax")
    implementation("androidx.camera:camera-video:$camerax")
    implementation("androidx.camera:camera-view:$camerax")
    // Videos vor dem Upload auf Full HD / 60 FPS bringen, falls nötig
    val media3 = "1.4.1"
    implementation("androidx.media3:media3-transformer:$media3")
    implementation("androidx.media3:media3-effect:$media3")
    implementation("androidx.media3:media3-common:$media3")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.zxing:core:3.5.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")

    testImplementation("junit:junit:4.13.2")
}
