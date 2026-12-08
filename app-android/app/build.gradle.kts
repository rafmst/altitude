plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val apiUrl = providers.gradleProperty("ALTITUDE_API_URL").orElse("http://10.0.2.2:8080/api").get().trimEnd('/')
val appVersionName = providers.gradleProperty("ALTITUDE_VERSION_NAME").get()
val appVersionCode = providers.gradleProperty("ALTITUDE_VERSION_CODE").get().toInt()
require(Regex("[0-9]+\\.[0-9]+\\.[0-9]+").matches(appVersionName)) { "ALTITUDE_VERSION_NAME must use major.minor.patch" }
require(appVersionCode > 0) { "ALTITUDE_VERSION_CODE must be positive" }
require(apiUrl.startsWith("https://") || apiUrl.startsWith("http://")) { "ALTITUDE_API_URL must be an HTTP(S) URL" }
val frontendDirectory = rootProject.file("../frontend")
val descriptionEditorAssets = layout.buildDirectory.dir("generated/descriptionEditor")
val installEditorDependencies by tasks.registering(Exec::class) {
    workingDir(frontendDirectory)
    commandLine("npm", "ci", "--no-audit", "--no-fund")
    onlyIf { !frontendDirectory.resolve("node_modules/vite/package.json").isFile }
}
val bundleDescriptionEditor by tasks.registering(Exec::class) {
    dependsOn(installEditorDependencies)
    workingDir(frontendDirectory)
    inputs.dir(frontendDirectory.resolve("src"))
    inputs.files(frontendDirectory.resolve("package-lock.json"), frontendDirectory.resolve("package.json"),
        frontendDirectory.resolve("scripts/build-android-editor.mjs"))
    outputs.dir(descriptionEditorAssets)
    commandLine("node", "scripts/build-android-editor.mjs", descriptionEditorAssets.get().asFile)
}
tasks.named("preBuild") { dependsOn(bundleDescriptionEditor) }

android {
    namespace = "com.altitude.android"
    compileSdk = 35
    defaultConfig {
        applicationId = "eu.rafms.altitude"
        minSdk = 26
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
        listOf(
            "ALTITUDE_FCM_APP_ID" to "google_app_id",
            "ALTITUDE_FCM_SENDER_ID" to "gcm_defaultSenderId",
            "ALTITUDE_FCM_API_KEY" to "google_api_key",
            "ALTITUDE_FCM_PROJECT_ID" to "project_id",
        ).forEach { (property, resource) ->
            val value = providers.gradleProperty(property).orNull.orEmpty()
            require(value.all { it.isLetterOrDigit() || it in ":_-" }) { "Invalid Firebase value for $property" }
            if (value.isNotEmpty()) resValue("string", resource, value)
        }
        buildConfigField("String", "API_URL", "\"${apiUrl.replace("\\", "\\\\").replace("\"", "\\\"")}\"")
    }
    val alphaKey = rootProject.file(".local/alpha-signing/alpha.jks")
    val alphaPassword = rootProject.file(".local/alpha-signing/password")
    signingConfigs {
        create("alpha") {
            if (alphaKey.exists() && alphaPassword.exists()) {
                storeFile = alphaKey
                storePassword = alphaPassword.readText().trim()
                keyAlias = "altitude-alpha"
                keyPassword = storePassword
            }
        }
    }
    buildTypes {
        create("alpha") {
            initWith(getByName("release"))
            applicationIdSuffix = ".alpha"
            versionNameSuffix = "-alpha"
            isDebuggable = false
            signingConfig = signingConfigs.getByName("alpha")
            matchingFallbacks += listOf("release")
        }
    }
    sourceSets.getByName("main").assets.srcDir(descriptionEditorAssets)
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    implementation("com.google.firebase:firebase-messaging:25.0.2")
    implementation("androidx.activity:activity-compose:1.8.2")
    implementation("androidx.compose.material3:material3:1.3.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
