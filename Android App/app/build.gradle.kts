import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Optional release signing. Values come from keystore.properties (project root) or, for CI,
// from environment variables (KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD).
// Relative paths are resolved against the project root first, then the app module.
// If no keystore file can be found, the release build is produced unsigned instead of failing.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun signingValue(envName: String, propName: String): String? =
    System.getenv(envName)?.takeIf { it.isNotBlank() } ?: keystoreProps.getProperty(propName)?.takeIf { it.isNotBlank() }

val releaseStoreFile: File? = signingValue("KEYSTORE_PATH", "storeFile")?.let { path ->
    val raw = File(path)
    if (raw.isAbsolute) raw else listOf(rootProject.file(path), file(path)).firstOrNull { it.exists() } ?: rootProject.file(path)
}?.takeIf { it.exists() }
val hasReleaseSigning = releaseStoreFile != null &&
    signingValue("KEYSTORE_PASSWORD", "storePassword") != null &&
    signingValue("KEY_ALIAS", "keyAlias") != null &&
    signingValue("KEY_PASSWORD", "keyPassword") != null
if (!hasReleaseSigning) {
    logger.warn("Animora: no usable release keystore found - the release build will be UNSIGNED.")
}

android {
    namespace = "com.hdplay4u.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.hdplay4u.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = releaseStoreFile
                storePassword = signingValue("KEYSTORE_PASSWORD", "storePassword")
                keyAlias = signingValue("KEY_ALIAS", "keyAlias")
                keyPassword = signingValue("KEY_PASSWORD", "keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            isDebuggable = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        debug {
            versionNameSuffix = "-debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    debugImplementation("androidx.compose.ui:ui-tooling")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

// ---------------------------------------------------------------------------
// Configuration guard (PRD 13): fail the build if AppConfig still holds
// placeholder values or a non-HTTPS start URL.
// ---------------------------------------------------------------------------
val verifyAppConfig = tasks.register("verifyAppConfig") {
    val cfg = file("src/main/java/com/hdplay4u/app/AppConfig.kt")
    inputs.file(cfg)
    doLast {
        val text = cfg.readText()
        val url = Regex("const val START_URL\\s*=\\s*\"([^\"]*)\"").find(text)?.groupValues?.get(1)
        require(url != null && url.startsWith("https://")) {
            "AppConfig.START_URL must be an https:// URL (found: $url)"
        }
        val hostsBlock = Regex("val TRUSTED_HOSTS[^=]*=\\s*setOf\\(([^)]*)\\)").find(text)?.groupValues?.get(1)
        require(hostsBlock != null && hostsBlock.contains("\"")) {
            "AppConfig.TRUSTED_HOSTS must list at least one host"
        }
        require(!url!!.contains("YOUR_") && !hostsBlock!!.contains("YOUR_")) {
            "verifyAppConfig v2: START_URL / TRUSTED_HOSTS still hold placeholder values."
        }
    }
}
tasks.named("preBuild") { dependsOn(verifyAppConfig) }
