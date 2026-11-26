package com.helix.iot.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.helix.iot.repository.ActionHistoryRepository;
import com.helix.iot.repository.DeviceRepository;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.eclipse.paho.client.mqttv3.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

@Service
public class MqttService implements MqttCallback {

    private static final long ESP_OFFLINE_TIMEOUT_MS = 6000;

    @Value("${mqtt.broker.url}")
    private String brokerUrl;

    @Value("${mqtt.client.id}")
    private String clientId;

    @Value("${mqtt.username}")
    private String username;

    @Value("${mqtt.password}")
    private String password;

    @Value("${mqtt.topic.sensor:esp32/sensors}")
    private String sensorTopic;

    @Value("${mqtt.topic.led1.status:esp32/led1/status}")
    private String led1StatusTopic;

    @Value("${mqtt.topic.led2.status:esp32/led2/status}")
    private String led2StatusTopic;

    @Value("${mqtt.topic.led3.status:esp32/led3/status}")
    private String led3StatusTopic;

    @Value("${mqtt.topic.led4.status:esp32/led4/status}")
    private String led4StatusTopic;

    private MqttClient client;
    private final SensorService sensorService;
    private final DeviceRepository deviceRepository;
    private final ActionHistoryRepository actionHistoryRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ConcurrentHashMap<Long, CompletableFuture<String>> pendingAcks = new ConcurrentHashMap<>();
    private final long serverStartedAt = System.currentTimeMillis();
    private volatile long lastEspActivityAt = 0;
    private ScheduledExecutorService offlineMonitor;

    public MqttService(SensorService sensorService,
                       DeviceRepository deviceRepository,
                       ActionHistoryRepository actionHistoryRepository,
                       SimpMessagingTemplate messagingTemplate) {
        this.sensorService = sensorService;
        this.deviceRepository = deviceRepository;
        this.actionHistoryRepository = actionHistoryRepository;
        this.messagingTemplate = messagingTemplate;
    }

    @PostConstruct
    public void init() {
        connectMqtt();
        offlineMonitor = Executors.newSingleThreadScheduledExecutor();
        offlineMonitor.scheduleAtFixedRate(this::syncOfflineDevicesIfNeeded, 2, 2, TimeUnit.SECONDS);
    }

    @PreDestroy
    public void cleanup() {
        if (offlineMonitor != null) {
            offlineMonitor.shutdownNow();
        }
        try {
            if (client != null && client.isConnected()) {
                client.disconnect();
            }
        } catch (MqttException ignored) {
        }
    }

    private void connectMqtt() {
        try {
            client = new MqttClient(brokerUrl, clientId + "_" + System.currentTimeMillis());
            MqttConnectOptions options = new MqttConnectOptions();
            options.setAutomaticReconnect(true);
            options.setCleanSession(true);
            options.setConnectionTimeout(10);

            if (username != null && !username.isEmpty()) {
                options.setUserName(username);
                options.setPassword(password.toCharArray());
            }

            client.setCallback(this);
            client.connect(options);

            client.subscribe(sensorTopic, 1);
            client.subscribe(led1StatusTopic, 1);
            client.subscribe(led2StatusTopic, 1);
            client.subscribe(led3StatusTopic, 1);
            client.subscribe(led4StatusTopic, 1);

            System.out.println("✅ Đã kết nối MQTT Broker! Đang lắng nghe cảm biến và 4 đèn.");
        } catch (MqttException e) {
            System.err.println("⚠️ Không thể kết nối MQTT Broker (" + brokerUrl + "): " + e.getMessage());
        }
    }

    public boolean isEspOnline() {
        long now = System.currentTimeMillis();
        long referenceTime = Math.max(lastEspActivityAt, serverStartedAt);
        return (now - referenceTime) < ESP_OFFLINE_TIMEOUT_MS;
    }

    public synchronized void syncOfflineDevicesIfNeeded() {
        if (isEspOnline()) {
            return;
        }
        try {
            deviceRepository.findAll().forEach(device -> {
                if (!"OFF".equalsIgnoreCase(device.getCurrentStatus())) {
                    device.setCurrentStatus("OFF");
                    deviceRepository.save(device);
                    messagingTemplate.convertAndSend("/topic/devices", Map.of(
                            "deviceId", device.getId(),
                            "status", "OFF"
                    ));
                }
            });
        } catch (Exception e) {
            System.err.println("⚠️ Lỗi đồng bộ trạng thái thiết bị offline: " + e.getMessage());
        }
    }

    public CompletableFuture<String> registerPendingAck(Long deviceId) {
        CompletableFuture<String> future = new CompletableFuture<>();
        CompletableFuture<String> previous = pendingAcks.put(deviceId, future);
        if (previous != null && !previous.isDone()) {
            previous.cancel(false);
        }
        return future;
    }

    public void clearPendingAck(Long deviceId, CompletableFuture<String> future) {
        pendingAcks.remove(deviceId, future);
    }

    @Override
    public void messageArrived(String topic, MqttMessage message) {
        String payload = new String(message.getPayload());

        if (topic.equals(sensorTopic)
                || topic.equals(led1StatusTopic)
                || topic.equals(led2StatusTopic)
                || topic.equals(led3StatusTopic)
                || topic.equals(led4StatusTopic)) {
            lastEspActivityAt = System.currentTimeMillis();
        }

        if (topic.equals(sensorTopic)) {
            try {
                JsonNode json = objectMapper.readTree(payload);
                Double temp = json.has("temp") ? json.get("temp").asDouble() :
                             (json.has("temperature") ? json.get("temperature").asDouble() : null);
                Double humid = json.has("humidity") ? json.get("humidity").asDouble() : null;
                Double light = json.has("light") ? json.get("light").asDouble() : null;
                Double wind = json.has("wind") ? json.get("wind").asDouble() : null;

                sensorService.saveSensorReading(1L, temp);
                sensorService.saveSensorReading(2L, humid);
                sensorService.saveSensorReading(3L, light);
                sensorService.saveSensorReading(4L, wind);

                Map<String, Object> realtimeData = new HashMap<>();
                realtimeData.put("temperature", temp);
                realtimeData.put("humidity", humid);
                realtimeData.put("light", light);
                realtimeData.put("wind", wind);
                realtimeData.put("time", LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss")));

                messagingTemplate.convertAndSend("/topic/sensors", realtimeData);
            } catch (Exception e) {
                System.err.println("❌ Lỗi phân tích JSON cảm biến: " + e.getMessage());
            }
        } else if (topic.equals(led1StatusTopic)) {
            updateDeviceAndHistoryStatus(1L, payload.toUpperCase().contains("ON") ? "ON" : "OFF");
        } else if (topic.equals(led2StatusTopic)) {
            updateDeviceAndHistoryStatus(2L, payload.toUpperCase().contains("ON") ? "ON" : "OFF");
        } else if (topic.equals(led3StatusTopic)) {
            updateDeviceAndHistoryStatus(3L, payload.toUpperCase().contains("ON") ? "ON" : "OFF");
        } else if (topic.equals(led4StatusTopic)) {
            updateDeviceAndHistoryStatus(4L, payload.toUpperCase().contains("ON") ? "ON" : "OFF");
        }
    }

    private void updateDeviceAndHistoryStatus(Long deviceId, String newStatus) {
        CompletableFuture<String> future = pendingAcks.remove(deviceId);
        if (future != null && !future.isDone()) {
            future.complete(newStatus);
        }

        deviceRepository.findById(deviceId).ifPresent(device -> {
            device.setCurrentStatus(newStatus);
            deviceRepository.save(device);
        });

        messagingTemplate.convertAndSend("/topic/devices", Map.of(
                "deviceId", deviceId,
                "status", newStatus
        ));
    }

    public boolean publishCommand(String topic, String message) {
        try {
            if (client != null && client.isConnected()) {
                MqttMessage mqttMessage = new MqttMessage(message.getBytes());
                mqttMessage.setQos(1);
                client.publish(topic, mqttMessage);
                return true;
            }
        } catch (MqttException e) {
            System.err.println("❌ Lỗi publish MQTT: " + e.getMessage());
        }
        return false;
    }

    @Override
    public void connectionLost(Throwable cause) {
        System.err.println("⚠️ Mất kết nối MQTT: " + cause.getMessage());
    }

    @Override
    public void deliveryComplete(IMqttDeliveryToken token) {}
}