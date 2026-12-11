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

// Keep Firebase API key, DB URL, and device email/password in secrets.h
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
const unsigned long BOOT_WIFI_RESET_HOLD_MS = 10000UL; // Hold 10s at boot to clear WiFi

// ----------------------------
// UPLOAD, WIFI & RECONNECT TIMERS
// ----------------------------
const unsigned long SENSOR_READ_INTERVAL_MS = 2000UL;     // DHT22 needs >= 2s between reads
const unsigned long UPLOAD_LATEST_INTERVAL_MS = 30000UL;  // Every 30 seconds
const unsigned long UPLOAD_HISTORY_INTERVAL_MS = 300000UL;// Every 5 minutes
const unsigned long WIFI_BOOT_TIMEOUT_MS = 20000UL;       // Wait 20s at boot before hotspot
const unsigned long WIFI_RETRY_INTERVAL_MS = 30000UL;     // Try reconnecting every 30s
const unsigned long WIFI_LOST_PORTAL_MS = 180000UL;       // Start hotspot after 3 min offline
const unsigned long NTP_RETRY_INTERVAL_MS = 15000UL;      // Retry NTP every 15s if not synced
const unsigned long FIREBASE_RETRY_INTERVAL_MS = 30000UL; // Never retry Firebase > once per 30s
const unsigned long FIREBASE_LOGIN_LOCKOUT_MS = 600000UL; // Pause 10 min on INVALID_LOGIN_CREDENTIALS
const unsigned long FIREBASE_TOO_MANY_MS = 1800000UL;     // Pause 30 min on TOO_MANY_ATTEMPTS_TRY_LATER

const char* SETUP_HOTSPOT_NAME = "RasoiSakhi-Setup";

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
// WIFI & FIREBASE STATE
// ----------------------------
WiFiManager wm;
bool wifiPortalActive = false;
bool wasWifiConnected = false;
bool ntpStarted = false;
bool ntpConfirmed = false;

FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;
bool firebaseReady = false;
bool firebaseAuthConfirmed = false;
bool firebaseLoginError = false;

unsigned long lastSensorReadMs = 0;
unsigned long lastLatestUploadMs = 0;
unsigned long lastHistoryUploadMs = 0;
unsigned long lastWifiRetryMs = 0;
unsigned long wifiDisconnectedSinceMs = 0;
unsigned long lastNtpAttemptMs = 0;
unsigned long lastTarePressMs = 0;
unsigned long nextFirebaseAttemptMs = 0;

String serialInputBuffer = "";

// Latest sensor values kept for OLED display
float lastTempC = NAN;
float lastHumidityPct = NAN;
int lastGasRaw = 0;
float lastWeightG = 0.0;
bool lastLoadReady = false;

void showOledMessage(const char* line1, const char* line2 = nullptr, const char* line3 = nullptr) {
  if (!oledReady) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.setCursor(0, 12);
  display.println(line1);
  if (line2) {
    display.setCursor(0, 26);
    display.println(line2);
  }
  if (line3) {
    display.setCursor(0, 40);
    display.println(line3);
  }
  display.display();
}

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
      Serial.print("Step 3: Firebase ready! Logged in as device. UID: ");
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
        Serial.println("Waiting 30 seconds before retrying Firebase login.");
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

void startWifiSetupPortal() {
  if (wifiPortalActive) return;
  Serial.print("Starting non-blocking WiFi setup hotspot: ");
  Serial.println(SETUP_HOTSPOT_NAME);
  Serial.println("Join this WiFi on your phone and open 192.168.4.1 to enter your WiFi.");

  wm.setConfigPortalBlocking(false);
  wm.setConfigPortalTimeout(0); // Stay open while reading sensors until WiFi is configured
  wm.startConfigPortal(SETUP_HOTSPOT_NAME);
  wifiPortalActive = true;
}

void clearSavedWifiAndStartPortal() {
  Serial.println("Clearing saved WiFi credentials...");
  showOledMessage("Clearing saved WiFi...", "Starting setup hotspot");

  firebaseReady = false;
  firebaseAuthConfirmed = false;
  ntpStarted = false;
  ntpConfirmed = false;
  wasWifiConnected = false;

  WiFi.disconnect(true, true);
  delay(200);
  wm.resetSettings();
  delay(200);

  wifiPortalActive = false;
  startWifiSetupPortal();
}

// Non-blocking serial command reader ("resetwifi")
void checkSerialCommands() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      serialInputBuffer.trim();
      serialInputBuffer.toLowerCase();
      if (serialInputBuffer == "resetwifi") {
        Serial.println("Serial command 'resetwifi' received!");
        clearSavedWifiAndStartPortal();
      } else if (serialInputBuffer.length() > 0) {
        Serial.print("Unknown command: ");
        Serial.println(serialInputBuffer);
        Serial.println("Type 'resetwifi' to clear saved WiFi.");
      }
      serialInputBuffer = "";
    } else if (serialInputBuffer.length() < 64) {
      serialInputBuffer += c;
    }
  }
}

void setupFirebase() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Skipping Firebase login: WiFi is not connected.");
    return;
  }
  if (getEpochMs() == 0) {
    Serial.println("Skipping Firebase login: NTP time is not synced yet.");
    nextFirebaseAttemptMs = millis() + FIREBASE_RETRY_INTERVAL_MS;
    return;
  }

  Serial.println("Step 3: Starting Firebase login...");
  Serial.print("Firebase DB host: ");
  Serial.println(FIREBASE_DATABASE_URL);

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
        showOledMessage("Scale Zeroed!");
        delay(600);
      } else {
        Serial.println("Tare pressed, but HX711 not ready.");
      }
    }
  }
}

void drawOledStatusAndSensors(bool wifiConnected, bool fbSignedIn) {
  if (!oledReady) return;

  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  if (wifiPortalActive) {
    // Show clear setup instructions while still showing live sensor values below
    display.setCursor(0, 0);
    display.println("WiFi lost - join");
    display.setCursor(0, 9);
    display.println("RasoiSakhi-Setup");
    display.setCursor(0, 18);
    display.println("to set up");
    display.drawLine(0, 28, 127, 28, SSD1306_WHITE);

    display.setCursor(0, 31);
    display.print("T:");
    if (!isnan(lastTempC)) { display.print(lastTempC, 1); display.print("C "); }
    else { display.print("-- "); }
    display.print("H:");
    if (!isnan(lastHumidityPct)) { display.print(lastHumidityPct, 0); display.println("%"); }
    else { display.println("--"); }

    display.setCursor(0, 41);
    display.print("Gas:");
    display.println(lastGasRaw);

    display.setCursor(0, 51);
    display.print("Wt:");
    if (lastLoadReady) { display.print(lastWeightG, 1); display.println("g"); }
    else { display.println("ERR"); }

    display.display();
    return;
  }

  // Normal header: WiFi status ("WiFi OK" or "WiFi: connecting...") or "Login error"
  display.setCursor(0, 0);
  if (firebaseLoginError) {
    display.print("RS  Login error");
  } else if (wifiConnected) {
    display.print("WiFi OK");
    display.setCursor(98, 0);
    display.print(fbSignedIn ? "F:OK" : "F:--");
  } else {
    display.print("WiFi: connecting...");
  }

  display.drawLine(0, 11, 127, 11, SSD1306_WHITE);

  display.setCursor(0, 16);
  display.print("Temp: ");
  if (!isnan(lastTempC)) {
    display.print(lastTempC, 1);
    display.println(" C");
  } else {
    display.println("--");
  }

  display.setCursor(0, 27);
  display.print("Humidity: ");
  if (!isnan(lastHumidityPct)) {
    display.print(lastHumidityPct, 1);
    display.println(" %");
  } else {
    display.println("--");
  }

  display.setCursor(0, 38);
  display.print("Gas Raw: ");
  display.println(lastGasRaw);

  display.setCursor(0, 49);
  display.print("Weight: ");
  if (lastLoadReady) {
    display.print(lastWeightG, 2);
    display.println(" g");
  } else {
    display.println("ERROR");
  }

  display.display();
}

// ----------------------------
// SETUP
// ----------------------------
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== RASOISAKHI BOOT ===");
  Serial.println("Tip: Type 'resetwifi' in Serial Monitor anytime to clear saved WiFi.");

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
    showOledMessage("RASOISAKHI", "Remove all weight...");
  }

  // Check if Tare button is held for 10 seconds at boot to clear saved WiFi
  bool forceWifiReset = false;
  if (digitalRead(TARE_BUTTON_PIN) == LOW) {
    Serial.println("Tare button held at boot. Keep holding for 10 seconds to clear saved WiFi...");
    unsigned long holdStart = millis();
    while (digitalRead(TARE_BUTTON_PIN) == LOW) {
      unsigned long heldMs = millis() - holdStart;
      int secsLeft = max(0, (int)((BOOT_WIFI_RESET_HOLD_MS - heldMs + 999) / 1000));
      if (oledReady) {
        display.clearDisplay();
        display.setTextSize(1);
        display.setCursor(0, 16);
        display.println("Hold to reset WiFi:");
        display.setCursor(0, 32);
        display.print(secsLeft);
        display.println(" seconds left...");
        display.display();
      }
      if (heldMs >= BOOT_WIFI_RESET_HOLD_MS) {
        forceWifiReset = true;
        break;
      }
      delay(100);
    }
  }

  // Zero Load Cell (short 2-second window to keep scale empty)
  Serial.println("Zeroing load cell...");
  showOledMessage("RASOISAKHI", "Zeroing scale...");
  delay(2000);

  if (scale.is_ready()) {
    scale.set_scale(LOADCELL_CALIBRATION_FACTOR);
    scale.tare();
    Serial.println("HX711 Connected & Zeroed!");
  } else {
    Serial.println("HX711 Not Detected!");
  }

  WiFi.mode(WIFI_STA);

  if (forceWifiReset) {
    clearSavedWifiAndStartPortal();
    Serial.println("RasoiSakhi System Ready (setup hotspot active)!");
    return;
  }

  // Step 1: Try saved WiFi for up to 20 seconds at boot
  Serial.println("Step 1: Connecting to saved WiFi (20s timeout)...");
  showOledMessage("RASOISAKHI", "WiFi: connecting...");
  WiFi.begin();

  unsigned long bootWaitStart = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - bootWaitStart < WIFI_BOOT_TIMEOUT_MS)) {
    checkSerialCommands();
    if (wifiPortalActive) break; // User typed resetwifi during boot
    delay(250);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    wasWifiConnected = true;
    Serial.print("Step 1: WiFi OK! IP: ");
    Serial.println(WiFi.localIP());
    showOledMessage("RASOISAKHI", "WiFi OK", "Syncing NTP time...");

    // Step 2: Start NTP time sync (non-blocking check continues in loop)
    Serial.println("Step 2: Requesting NTP time (IST, UTC+5:30)...");
    configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");
    ntpStarted = true;
    lastNtpAttemptMs = millis();
  } else if (!wifiPortalActive) {
    Serial.println("WiFi not connected after 20s -> starting non-blocking setup hotspot.");
    wifiDisconnectedSinceMs = millis();
    startWifiSetupPortal();
  }

  Serial.println("RasoiSakhi System Ready!");
}

// ----------------------------
// MAIN LOOP (non-blocking)
// ----------------------------
void loop() {
  unsigned long nowMs = millis();

  // 1. Always keep serial commands, tare button, and WiFiManager portal responsive
  checkSerialCommands();
  handleTareButton();
  if (wifiPortalActive) {
    wm.process();
  }

  bool wifiConnected = (WiFi.status() == WL_CONNECTED);

  // 2. Track WiFi state transitions & reconnect / hotspot fallback
  if (wifiConnected) {
    if (!wasWifiConnected) {
      wasWifiConnected = true;
      wifiDisconnectedSinceMs = 0;
      Serial.print("Step 1: WiFi OK! IP: ");
      Serial.println(WiFi.localIP());
      if (wifiPortalActive) {
        wm.stopConfigPortal();
        wifiPortalActive = false;
        Serial.println("Setup hotspot closed (WiFi connected).");
      }
    }
  } else {
    if (wasWifiConnected) {
      wasWifiConnected = false;
      wifiDisconnectedSinceMs = nowMs;
      lastWifiRetryMs = nowMs;
      Serial.println("WiFi connection lost! Will try reconnecting every 30s.");
    } else if (wifiDisconnectedSinceMs == 0) {
      wifiDisconnectedSinceMs = nowMs;
    }

    if (!wifiPortalActive) {
      if (nowMs - lastWifiRetryMs >= WIFI_RETRY_INTERVAL_MS) {
        lastWifiRetryMs = nowMs;
        Serial.println("WiFi lost -> Attempting reconnect...");
        WiFi.reconnect();
      }
      if (nowMs - wifiDisconnectedSinceMs >= WIFI_LOST_PORTAL_MS) {
        Serial.println("WiFi failed for 3 minutes -> Starting setup hotspot.");
        startWifiSetupPortal();
      }
    }
  }

  // 3. Step 2 & Step 3: Only start NTP after WiFi, and Firebase login after NTP is ready
  if (wifiConnected) {
    if (!ntpStarted || (getEpochMs() == 0 && (nowMs - lastNtpAttemptMs >= NTP_RETRY_INTERVAL_MS))) {
      ntpStarted = true;
      lastNtpAttemptMs = nowMs;
      Serial.println("Step 2: Requesting NTP time (IST, UTC+5:30)...");
      configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, "pool.ntp.org", "time.nist.gov");
    }

    if (!ntpConfirmed && getEpochMs() > 0) {
      ntpConfirmed = true;
      Serial.println("Step 2: NTP time ready!");
    }

    if (ntpConfirmed && !firebaseReady && (long)(nowMs - nextFirebaseAttemptMs) >= 0) {
      nextFirebaseAttemptMs = nowMs + FIREBASE_RETRY_INTERVAL_MS;
      if (firebaseLoginError) {
        firebaseLoginError = false;
        Serial.println("Login pause ended. Retrying Firebase email/password sign-in...");
      }
      setupFirebase();
    }
  }

  // 4. Read sensors & update OLED every 2 seconds (never blocks the loop)
  if (nowMs - lastSensorReadMs >= SENSOR_READ_INTERVAL_MS || lastSensorReadMs == 0) {
    lastSensorReadMs = nowMs;

    lastTempC = dht.readTemperature();
    lastHumidityPct = dht.readHumidity();
    lastGasRaw = readSmoothedGasRaw();
    lastLoadReady = scale.is_ready();
    if (lastLoadReady) {
      lastWeightG = scale.get_units(5);
    }

    // Print sensor summary to Serial Monitor
    Serial.println("\n--- RASOISAKHI DATA ---");
    if (wifiConnected) {
      Serial.print("WiFi: OK (");
      Serial.print(WiFi.localIP());
      Serial.print(" | RSSI: ");
      Serial.print(WiFi.RSSI());
      Serial.println(" dBm)");
    } else if (wifiPortalActive) {
      Serial.print("WiFi: Lost (Hotspot active: ");
      Serial.print(SETUP_HOTSPOT_NAME);
      Serial.println(")");
    } else {
      Serial.println("WiFi: Connecting...");
    }

    if (!isnan(lastTempC)) {
      Serial.print("Temperature: ");
      Serial.print(lastTempC, 1);
      Serial.println(" C");
    } else {
      Serial.println("Temperature: Sensor Error");
    }

    if (!isnan(lastHumidityPct)) {
      Serial.print("Humidity: ");
      Serial.print(lastHumidityPct, 1);
      Serial.println(" %");
    } else {
      Serial.println("Humidity: Sensor Error");
    }

    Serial.print("MQ135 Raw: ");
    Serial.println(lastGasRaw);

    if (lastLoadReady) {
      Serial.print("Weight: ");
      Serial.print(lastWeightG, 2);
      Serial.println(" g");
    } else {
      Serial.println("HX711 not ready");
    }

    // Upload to Firebase (30s latest, 5m history)
    bool fbSignedIn =
        wifiConnected &&
        ntpConfirmed &&
        firebaseReady &&
        !firebaseLoginError &&
        Firebase.ready();

    if (fbSignedIn) {
      if (nowMs - lastLatestUploadMs >= UPLOAD_LATEST_INTERVAL_MS || lastLatestUploadMs == 0) {
        FirebaseJson json;
        if (buildReadingsJson(json, lastTempC, lastHumidityPct, lastGasRaw, lastWeightG, lastLoadReady)) {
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
        if (buildReadingsJson(json, lastTempC, lastHumidityPct, lastGasRaw, lastWeightG, lastLoadReady)) {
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

    drawOledStatusAndSensors(wifiConnected, fbSignedIn);
  }

  delay(20); // Short yield so WiFiManager portal, Serial, and Tare button stay snappy
}
