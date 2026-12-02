#include <Arduino.h> // Required for PlatformIO; safe to keep in Arduino IDE
#include <Wire.h>
#include <WiFi.h>
#include <WiFiManager.h> // Captive portal for phone WiFi setup
#include <time.h>
#include <sys/time.h>
#include <DHT.h>
#include <HX711.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Firebase_ESP_Client.h>
#include <addons/TokenHelper.h>
#include <addons/RTDBHelper.h>

// Keep all WiFi & Firebase passwords in secrets.h (never in this file)
#include "secrets.h"

// ----------------------------
// CALIBRATION CONSTANTS (tune these later!)
// ----------------------------
// Adjust this factor using a known weight (e.g. a 500 g packet)
const float LOADCELL_CALIBRATION_FACTOR = 472.2683;
// Clean-fridge MQ-135 baseline reading (adjust after 24h in clean fridge)
const int GAS_BASELINE = 135;

// ----------------------------
// TARE (ZERO) BUTTON
// ----------------------------
// Connect one leg of your push button to this GPIO pin and the other leg to GND.
// Change 27 to whichever free GPIO pin you used on your ESP32.
#define TARE_BUTTON_PIN 27

// ----------------------------
// UPLOAD & RECONNECT TIMERS
// ----------------------------
const unsigned long UPLOAD_LATEST_INTERVAL_MS = 30000UL;   // Every 30 seconds
const unsigned long UPLOAD_HISTORY_INTERVAL_MS = 300000UL; // Every 5 minutes
const unsigned long WIFI_RETRY_INTERVAL_MS = 15000UL;      // Reconnect check every 15s

// India Standard Time (UTC+5:30 = 5 * 3600 + 30 * 60 = 19800 seconds)
const long GMT_OFFSET_SEC = 19800;
const int DAYLIGHT_OFFSET_SEC = 0;

// ----------------------------
// DHT SENSOR
// ----------------------------
#define DHTPIN 16
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

// ----------------------------
// MQ135 GAS SENSOR
// ----------------------------
#define MQ135_PIN 34

// ----------------------------
// LOAD CELL + HX711
// ----------------------------
#define DOUT 32
#define SCK  33
HX711 scale;

// ----------------------------
// OLED DISPLAY
// ----------------------------
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1
#define OLED_ADDRESS 0x3C

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
bool oledReady = false;

// ----------------------------
// FIREBASE OBJECTS
// ----------------------------
FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;
bool firebaseReady = false;

unsigned long lastLatestUploadMs = 0;
unsigned long lastHistoryUploadMs = 0;
unsigned long lastWifiRetryMs = 0;
unsigned long lastTarePressMs = 0;

// Returns current Unix timestamp in milliseconds (or 0 if NTP not synced yet)
uint64_t getEpochMs() {
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  if (tv.tv_sec < 1700000000) {
    return 0; // Clock not synced with NTP yet
  }
  return (uint64_t)tv.tv_sec * 1000ULL + (uint64_t)(tv.tv_usec / 1000ULL);
}

void setupFirebase() {
  config.api_key = FIREBASE_API_KEY;
  config.database_url = FIREBASE_DATABASE_URL;

  auth.user.email = DEVICE_EMAIL;
  auth.user.password = DEVICE_PASSWORD;

  config.token_status_callback = tokenStatusCallback;
  Firebase.reconnectNetwork(true);
  fbdo.setBSSLBufferSize(4096, 1024);

  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);
  firebaseReady = true;
  Serial.println("Firebase initialized!");
}

// Build JSON payload, skipping any NaN or failed sensor readings
bool buildReadingsJson(FirebaseJson& json, float temperature, float humidity, int gasValue, float weight, bool loadReady) {
  uint64_t nowMs = getEpochMs();
  if (nowMs == 0) {
    Serial.println("NTP time not synced yet; skipping upload.");
    return false;
  }

  json.clear();
  bool hasAnySensor = false;

  if (!isnan(temperature)) {
    json.set("tempC", roundf(temperature * 10.0f) / 10.0f);
    hasAnySensor = true;
  }
  if (!isnan(humidity)) {
    json.set("humidityPct", roundf(humidity * 10.0f) / 10.0f);
    hasAnySensor = true;
  }
  if (gasValue >= 0) {
    json.set("gasRaw", gasValue);
    hasAnySensor = true;
  }
  if (loadReady && !isnan(weight)) {
    json.set("weightG", roundf(weight * 10.0f) / 10.0f);
    hasAnySensor = true;
  }

  if (!hasAnySensor) return false;

  json.set("gasBaseline", GAS_BASELINE);
  json.set("updatedAt", (double)nowMs);
  return true;
}

void handleTareButton() {
  if (digitalRead(TARE_BUTTON_PIN) == LOW) {
    unsigned long now = millis();
    if (now - lastTarePressMs > 600) {
      lastTarePressMs = now;
      if (scale.is_ready()) {
        scale.tare();
        Serial.println("Tare button pressed -> Scale zeroed!");
        if (oledReady) {
          display.clearDisplay();
          display.setTextSize(1);
          display.setCursor(18, 26);
          display.println("Scale Zeroed!");
          display.display();
          delay(800);
        }
      } else {
        Serial.println("Tare pressed, but HX711 not ready.");
      }
    }
  }
}

// ----------------------------
// SETUP
// ----------------------------
void setup() {
  Serial.begin(115200);

  // Tare button uses internal pull-up (press connects GPIO to GND)
  pinMode(TARE_BUTTON_PIN, INPUT_PULLUP);

  // Start DHT & MQ135 ADC
  dht.begin();
  analogReadResolution(12);

  // Start HX711
  scale.begin(DOUT, SCK);

  // Start OLED using ESP32 I2C pins
  Wire.begin(21, 22);
  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS)) {
    Serial.println("OLED not detected!");
  } else {
    oledReady = true;
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(15, 15);
    display.println("RASOISAKHI");
    display.setCursor(10, 32);
    display.println("Remove all weight...");
    display.display();
  }

  // Zero Load Cell (3-second window to keep scale empty)
  Serial.println("Remove all weight from load cell...");
  delay(3000);

  if (scale.is_ready()) {
    scale.set_scale(LOADCELL_CALIBRATION_FACTOR);
    scale.tare();
    Serial.println("HX711 Connected & Zeroed!");
  } else {
    Serial.println("HX711 Not Detected!");
  }

  // Connect to Wi-Fi via WiFiManager (creates "RasoiSakhi-Setup" hotspot if no WiFi saved)
  WiFi.mode(WIFI_STA);
  WiFiManager wm;
  wm.setConfigPortalTimeout(180); // 3-minute timeout so sensors still run offline if skipped

  // Optional: hold the Tare button while powering on to clear saved WiFi
  if (digitalRead(TARE_BUTTON_PIN) == LOW) {
    Serial.println("Tare button held at boot -> Resetting saved WiFi...");
    if (oledReady) {
      display.clearDisplay();
      display.setCursor(10, 24);
      display.println("Resetting WiFi...");
      display.display();
    }
    wm.resetSettings();
    delay(1000);
  }

  if (oledReady) {
    display.clearDisplay();
    display.setCursor(15, 10);
    display.println("RASOISAKHI");
    display.setCursor(6, 28);
    display.println("WiFi Setup Hotspot:");
    display.setCursor(10, 42);
    display.println("RasoiSakhi-Setup");
    display.display();
  }

  Serial.println("Connecting to WiFi (or starting RasoiSakhi-Setup portal)...");
  bool connected = wm.autoConnect("RasoiSakhi-Setup");

  if (connected && WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi Connected!");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());

    // Sync India time (UTC+5:30)
    configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");
    Serial.println("Syncing NTP time (IST)...");
    setupFirebase();
  } else {
    Serial.println("\nWiFi Setup timed out! Running sensors offline...");
  }

  Serial.println("RasoiSakhi System Ready!");
}

// ----------------------------
// MAIN LOOP
// ----------------------------
void loop() {
  handleTareButton();

  bool wifiConnected = (WiFi.status() == WL_CONNECTED);

  // Auto-reconnect WiFi without restarting if it drops (uses saved credentials)
  if (!wifiConnected && (millis() - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS)) {
    lastWifiRetryMs = millis();
    Serial.println("WiFi dropped. Attempting reconnect...");
    WiFi.reconnect();
  }

  // Initialize Firebase once WiFi comes back if it failed during setup
  if (wifiConnected && !firebaseReady) {
    configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");
    setupFirebase();
  }

  // Read DHT22
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  // Read MQ135
  int gasValue = analogRead(MQ135_PIN);

  // Read Load Cell
  float weight = 0.0;
  bool loadReady = scale.is_ready();
  if (loadReady) {
    weight = scale.get_units(10);
  }

  // ----------------------------
  // SERIAL MONITOR
  // ----------------------------
  Serial.println("\n--- RASOISAKHI DATA ---");

  if (wifiConnected) {
    Serial.print("WiFi: Connected (");
    Serial.print(WiFi.localIP());
    Serial.print(" | RSSI: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm)");
  } else {
    Serial.println("WiFi: Disconnected");
  }

  if (!isnan(temperature)) {
    Serial.print("Temperature: ");
    Serial.print(temperature, 1);
    Serial.println(" C");
  } else {
    Serial.println("Temperature: Sensor Error");
  }

  if (!isnan(humidity)) {
    Serial.print("Humidity: ");
    Serial.print(humidity, 1);
    Serial.println(" %");
  } else {
    Serial.println("Humidity: Sensor Error");
  }

  Serial.print("MQ135 Raw: ");
  Serial.println(gasValue);

  if (loadReady) {
    Serial.print("Weight: ");
    Serial.print(weight, 2);
    Serial.println(" g");
  } else {
    Serial.println("HX711 not ready");
  }

  // ----------------------------
  // FIREBASE UPLOADS (30s latest, 5m history)
  // ----------------------------
  bool fbSignedIn = wifiConnected && firebaseReady && Firebase.ready();
  unsigned long nowMs = millis();

  if (fbSignedIn && (nowMs - lastLatestUploadMs >= UPLOAD_LATEST_INTERVAL_MS || lastLatestUploadMs == 0)) {
    FirebaseJson json;
    if (buildReadingsJson(json, temperature, humidity, gasValue, weight, loadReady)) {
      if (Firebase.RTDB.updateNode(&fbdo, "/readings/latest", &json)) {
        lastLatestUploadMs = nowMs;
        Serial.println("Firebase: Updated /readings/latest");
      } else {
        Serial.print("Firebase /latest error: ");
        Serial.println(fbdo.errorReason());
      }
    }
  }

  if (fbSignedIn && (nowMs - lastHistoryUploadMs >= UPLOAD_HISTORY_INTERVAL_MS || lastHistoryUploadMs == 0)) {
    FirebaseJson json;
    if (buildReadingsJson(json, temperature, humidity, gasValue, weight, loadReady)) {
      if (Firebase.RTDB.pushJSON(&fbdo, "/readings/history", &json)) {
        lastHistoryUploadMs = nowMs;
        Serial.println("Firebase: Pushed to /readings/history");
      } else {
        Serial.print("Firebase /history error: ");
        Serial.println(fbdo.errorReason());
      }
    }
  }

  // ----------------------------
  // OLED DISPLAY
  // ----------------------------
  if (oledReady) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    // Header + Wi-Fi & Firebase status
    display.setCursor(0, 0);
    display.print("RASOISAKHI");
    display.setCursor(74, 0);
    display.print(wifiConnected ? "W:OK" : "W:--");
    display.print(" ");
    display.print(fbSignedIn ? "F:OK" : "F:--");

    display.drawLine(0, 12, 127, 12, SSD1306_WHITE);

    display.setCursor(0, 17);
    display.print("Temp: ");
    if (!isnan(temperature)) {
      display.print(temperature, 1);
      display.println(" C");
    } else {
      display.println("--");
    }

    display.setCursor(0, 27);
    display.print("Humidity: ");
    if (!isnan(humidity)) {
      display.print(humidity, 1);
      display.println(" %");
    } else {
      display.println("--");
    }

    display.setCursor(0, 37);
    display.print("Gas Raw: ");
    display.println(gasValue);

    display.setCursor(0, 47);
    display.print("Weight: ");
    if (loadReady) {
      display.print(weight, 2);
      display.println(" g");
    } else {
      display.println("ERROR");
    }

    display.drawLine(0, 58, 127, 58, SSD1306_WHITE);
    display.display();
  }

  delay(2000); // DHT22 requires at least 2 seconds between reads
}
