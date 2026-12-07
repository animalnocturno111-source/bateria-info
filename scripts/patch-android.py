# Ajusta el proyecto Android generado por Capacitor:
#  - Bluetooth sin pedir ubicación en Android 12+ (neverForLocation)
#  - Número de versión = número de compilación (para que las actualizaciones se instalen encima)
import re
import sys

run = int(sys.argv[1]) if len(sys.argv) > 1 else 1

man_path = "android/app/src/main/AndroidManifest.xml"
man = open(man_path, encoding="utf-8").read()
if "xmlns:tools" not in man:
    man = man.replace("<manifest ", '<manifest xmlns:tools="http://schemas.android.com/tools" ', 1)
perms = """
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" android:maxSdkVersion="30" tools:node="replace" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30" tools:node="replace" />
    <uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" tools:targetApi="s" tools:node="replace" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" tools:targetApi="s" />
"""
if "neverForLocation" not in man:  # no duplicar al compilar varias veces en local
    man = re.sub(r"(<manifest[^>]*>)", r"\1" + perms, man, count=1)

# Segundo plano (servicio en primer plano para dispositivo conectado) y widget.
if "FOREGROUND_SERVICE_CONNECTED_DEVICE" not in man:
    bg_perms = """
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
"""
    man = re.sub(r"(<manifest[^>]*>)", lambda m: m.group(1) + bg_perms, man, count=1)
    app_items = """
        <receiver android:name="io.capawesome.capacitorjs.plugins.foregroundservice.NotificationActionBroadcastReceiver" />
        <service android:name="io.capawesome.capacitorjs.plugins.foregroundservice.AndroidForegroundService" android:foregroundServiceType="connectedDevice" />
        <receiver android:name=".BateriaWidget" android:exported="false">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/bateria_widget_info" />
        </receiver>
    """
    man = man.replace("</application>", app_items + "</application>", 1)
open(man_path, "w", encoding="utf-8").write(man)

# Código y recursos nativos propios (widget y actividad principal).
import shutil
java_dest = "android/app/src/main/java/io/github/animalnocturno/bateriainfo"
shutil.copytree("native/android/java", java_dest, dirs_exist_ok=True)
shutil.copytree("native/android/res", "android/app/src/main/res", dirs_exist_ok=True)

gradle_path = "android/app/build.gradle"
g = open(gradle_path, encoding="utf-8").read()
g = re.sub(r"versionCode \d+", f"versionCode {run}", g)
g = re.sub(r'versionName "[^"]*"', f'versionName "1.{run}"', g)
open(gradle_path, "w", encoding="utf-8").write(g)
print("Android ajustado, versión", run)
