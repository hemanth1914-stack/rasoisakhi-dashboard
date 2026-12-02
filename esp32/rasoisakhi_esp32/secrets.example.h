#pragma once

// WiFi credentials are now entered from your phone via the "RasoiSakhi-Setup"
// WiFiManager hotspot — no need to hardcode them here!

// 1. Firebase Project Settings -> Web API Key & Realtime Database URL
// Note: Use your database host without "https://" or trailing "/"
// Example: "rasoisakhi-12345-default-rtdb.asia-southeast1.firebasedatabase.app"
#define FIREBASE_API_KEY "YOUR_FIREBASE_WEB_API_KEY"
#define FIREBASE_DATABASE_URL "YOUR_PROJECT_ID-default-rtdb.firebaseio.com"

// 2. The Email/Password user you created in Firebase Authentication for this ESP32
#define DEVICE_EMAIL "esp32@rasoisakhi.local"
#define DEVICE_PASSWORD "YOUR_DEVICE_PASSWORD"
