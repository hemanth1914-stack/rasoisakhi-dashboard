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
const unsigned long FIREBASE_RETRY_INTERVAL_MS = 30000UL;   // Never retry Firebase > once per 30s
const unsigned long FIREBASE_LOGIN_LOCKOUT_MS = 600000UL;   // Pause 10 min on INVALID_LOGIN_CREDENTIALS
const unsigned long FIREBASE_TOO_MANY_MS = 1800000UL;       // Pause 30 min on TOO_MANY_ATTEMPTS_TRY_LATER

// India Standard Time (UTC+5:30 = 5 * 3600 + 30 * 60 = 19800 seconds)
const long GMT_OFFSET_SEC = 19800;
const int DAYLIGHT_OFFSET_SEC = 0;

// ----------------------------
// DHT SENSOR
// ----------------------------
#define DHTPIN 4
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

// ----------------------------
// MQ135 GAS SENSOR
// ----------------------------
#define MQ135_PIN 34

// ----------------------------
// LOAD CELL + HX711
// ----------------------------
#define DOUT 18
#define SCK  19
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
bool firebaseAuthConfirmed = false;
bool firebaseLoginError = false;

unsigned long lastLatestUploadMs = 0;
unsigned long lastHistoryUploadMs = 0;
unsigned long lastWifiRetryMs = 0;
unsigned long lastTarePressMs = 0;
unsigned long nextFirebaseAttemptMs = 0;

// Custom token status callback: prints real token status, UID on success, and enforces lockouts
void onFirebaseTokenStatus(TokenInfo info) {
  Serial.print("Firebase token status: ");
  switch (info.status) {
    case token_status_uninitialized:
      Serial.println("uninitialized");
      break;
    case token_status_on_signing:
      Serial.println("signing in...");
      break;
    case token_status_ready:
      Serial.println("ready");
      firebaseAuthConfirmed = true;
      firebaseLoginError = false;
      Serial.print("Logged in as device. UID: ");
      Serial.println(auth.token.uid.c_str());
      break;
    case token_status_error: {
      Serial.println("error");
      firebaseAuthConfirmed = false;
      firebaseReady = false;
      String errMsg = String(info.error.message.c_str());
      Serial.print("[FIREBASE AUTH ERROR] ");
      Serial.println(errMsg);

      if (errMsg.indexOf("INVALID_LOGIN_CREDENTIALS") >= 0) {
        firebaseLoginError = true;
        nextFirebaseAttemptMs = millis() + FIREBASE_LOGIN_LOCKOUT_MS;
        Serial.println("Check DEVICE_EMAIL and DEVICE_PASSWORD in secrets.h and that they match the user in Firebase Authentication.");
        Serial.println("Pausing Firebase retries for 10 minutes. Sensors & OLED stay active.\n");
      } else if (errMsg.indexOf("TOO_MANY_ATTEMPTS_TRY_LATER") >= 0) {
        firebaseLoginError = true;
        nextFirebaseAttemptMs = millis() + FIREBASE_TOO_MANY_MS;
        Serial.println("Firebase temporarily blocked login attempts (TOO_MANY_ATTEMPTS_TRY_LATER).");
        Serial.println("Pausing Firebase retries for 30 minutes. Sensors & OLED stay active.\n");
      } else {
        nextFirebaseAttemptMs = millis() + FIREBASE_RETRY_INTERVAL_MS;
        Serial.println("Waiting 30 seconds before retrying.");
      }
      break;
    }
    default:
      Serial.println((int)info.status);
      break;
  }
}

// Returns current Unix timestamp in milliseconds (or 0 if NTP not synced yet)
uint64_t getEpochMs() {
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  if (tv.tv_sec < 1700000000) {
    return 0; // Clock not synced with NTP yet
  }
  return (uint64_t)tv.tv_sec * 1000ULL + (uint64_t)(tv.tv_usec / 1000ULL);
}

bool syncNtpTime(unsigned long timeoutMs = 10000UL) {
  configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");
  Serial.print("Syncing NTP time (IST)");
  unsigned long start = millis();
  while (getEpochMs() == 0 && (millis() - start < timeoutMs)) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();
  if (getEpochMs() == 0) {
    Serial.println("NTP sync timed out (will retry in loop).");
    return false;
  }
  Serial.println("NTP time synced!");
  return true;
}

void setupFirebase() {
  if (getEpochMs() == 0) {
    Serial.println("Skipping Firebase login: NTP time is not synced yet.");
    nextFirebaseAttemptMs = millis() + FIREBASE_RETRY_INTERVAL_MS;
    return;
  }

  Serial.print("Firebase DB host: ");
  Serial.println(FIREBASE_DATABASE_URL);
  Serial.println("Signing in to Firebase with device email & password...");

  // Correct Mobizt order: api_key, database_url, user email/password, token callback, begin, reconnectWiFi
  config.api_key = FIREBASE_API_KEY;
  config.database_url = FIREBASE_DATABASE_URL;
  auth.user.email = DEVICE_EMAIL;
  auth.user.password = DEVICE_PASSWORD;
  config.token_status_callback = onFirebaseTokenStatus;

  Firebase.reconnectNetwork(true);
  fbdo.setBSSLBufferSize(4096, 1024);

  firebaseAuthConfirmed = false;
  nextFirebaseAttemptMs = millis() + FIREBASE_RETRY_INTERVAL_MS;
  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);
  firebaseReady = true;

  bool readyNow = Firebase.ready();
  Serial.print("Firebase.ready() at startup: ");
  Serial.println(readyNow ? "true" : "false");
}

// Read MQ-135 gas sensor averaged over 20 samples (10 ms apart) to reduce ADC noise
int readSmoothedGasRaw() {
  long sum = 0;
  const int SAMPLES = 20;
  for (int i = 0; i < SAMPLES; i++) {
    sum += analogRead(MQ135_PIN);
    delay(10);
  }
  return (int)(sum / SAMPLES);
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

    // 2) Wait for India NTP time (UTC+5:30) before Firebase sign-up
    syncNtpTime();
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

  // Sync NTP if WiFi came back after being offline during setup
  if (wifiConnected && getEpochMs() == 0) {
    configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");
  }

  // Read DHT22
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  // Read MQ135 (20-sample average, 10ms apart)
  int gasValue = readSmoothedGasRaw();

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
  unsigned long nowMs = millis();

  if (wifiConnected && !firebaseReady && (long)(nowMs - nextFirebaseAttemptMs) >= 0) {
    // Enforce at least 30s cooldown (or 10m after login error) before retrying
    nextFirebaseAttemptMs = nowMs + FIREBASE_RETRY_INTERVAL_MS;
    if (firebaseLoginError) {
      firebaseLoginError = false;
      Serial.println("Login pause ended. Retrying Firebase email/password sign-in...");
    }
    setupFirebase();
  }

  bool fbSignedIn =
      wifiConnected &&
      firebaseReady &&
      !firebaseLoginError &&
      Firebase.ready();

  if (!fbSignedIn) {
    Serial.println("Skipping Firebase upload: Firebase.ready() is false.");
  } else {
    if (nowMs - lastLatestUploadMs >= UPLOAD_LATEST_INTERVAL_MS || lastLatestUploadMs == 0) {
      FirebaseJson json;
      if (buildReadingsJson(json, temperature, humidity, gasValue, weight, loadReady)) {
        lastLatestUploadMs = nowMs;
        if (Firebase.RTDB.updateNode(&fbdo, "/readings/latest", &json)) {
          Serial.println("UPLOAD OK: /readings/latest");
        } else {
          Serial.print("UPLOAD FAILED (/readings/latest) | HTTP ");
          Serial.print(fbdo.httpCode());
          Serial.print(" | Reason: ");
          Serial.println(fbdo.errorReason());
        }
      }
    }

    if (nowMs - lastHistoryUploadMs >= UPLOAD_HISTORY_INTERVAL_MS || lastHistoryUploadMs == 0) {
      FirebaseJson json;
      if (buildReadingsJson(json, temperature, humidity, gasValue, weight, loadReady)) {
        lastHistoryUploadMs = nowMs;
        if (Firebase.RTDB.pushJSON(&fbdo, "/readings/history", &json)) {
          Serial.println("UPLOAD OK: /readings/history");
        } else {
          Serial.print("UPLOAD FAILED (/readings/history) | HTTP ");
          Serial.print(fbdo.httpCode());
          Serial.print(" | Reason: ");
          Serial.println(fbdo.errorReason());
        }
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
    if (firebaseLoginError) {
      display.print("RS");
      display.setCursor(58, 0);
      display.print("Login error");
    } else {
      display.print("RASOISAKHI");
      display.setCursor(74, 0);
      display.print(wifiConnected ? "W:OK" : "W:--");
      display.print(" ");
      display.print(fbSignedIn ? "F:OK" : "F:--");
    }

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
