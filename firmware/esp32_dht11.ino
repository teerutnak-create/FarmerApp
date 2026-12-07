#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <DHT.h>

const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SENSOR_API_URL = "https://YOUR_VERCEL_DOMAIN/api/sensor";
const char* SENSOR_TOKEN = "YOUR_ESP32_SENSOR_TOKEN";

#define DHTPIN 14
#define DHTTYPE DHT11

const char* DEVICE_ID = "ESP32-DHT11-01";
const char* PLOT_ID = "A1";

DHT dht(DHTPIN, DHTTYPE);

void setup() {
  Serial.begin(115200);
  dht.begin();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.printf("Connected: %s\n", WiFi.localIP().toString().c_str());
}

void sendHumidity(float humidity) {
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.reconnect();
    return;
  }

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  http.begin(client, SENSOR_API_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + SENSOR_TOKEN);

  String payload = "{\"deviceId\":\"";
  payload += DEVICE_ID;
  payload += "\",\"plotId\":\"";
  payload += PLOT_ID;
  payload += "\",\"humidity\":";
  payload += String(humidity, 1);
  payload += "}";

  int status = http.POST(payload);
  String response = http.getString();
  Serial.printf("HTTP %d: %s\n", status, response.c_str());
  http.end();
}

void loop() {
  delay(3000);

  float humidity = dht.readHumidity();
  if (isnan(humidity)) {
    Serial.println("Failed to read DHT11");
    return;
  }

  Serial.printf("Humidity: %.1f%%\n", humidity);
  sendHumidity(humidity);
  delay(27000);
}
