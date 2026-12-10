import type { PresenceConfig, VoiceAnchorConfig } from './types';
import type { ZipEntryInput } from './zipBuilder';

export function generateJavaHostFiles(
  voiceConfig: VoiceAnchorConfig,
  presence: PresenceConfig
): ZipEntryInput[] {
  const defaultGuild = voiceConfig.guildId || '';
  const defaultChannel = voiceConfig.channelId || '';
  const defaultStatus = presence.onlineStatus || 'online';
  const enabledActivities = (presence.activities || []).filter((a) => a.enabled && a.name.trim());
  const firstActivity = enabledActivities[0];
  const defaultActName = (firstActivity?.name || 'VALORANT').replace(/"/g, '\\"');
  const defaultActDetails = (firstActivity?.details || 'In Match').replace(/"/g, '\\"');
  const defaultActType = firstActivity?.activityType ?? 0;

  const pomXml = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.nujuz</groupId>
  <artifactId>nujuz-java-host</artifactId>
  <version>1.0.0</version>
  <properties>
    <maven.compiler.source>17</maven.compiler.source>
    <maven.compiler.target>17</maven.compiler.target>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>
  <build>
    <plugins>
      <plugin>
        <groupId>org.apache.maven.plugins</groupId>
        <artifactId>maven-jar-plugin</artifactId>
        <version>3.3.0</version>
        <configuration>
          <archive>
            <manifest>
              <mainClass>com.nujuz.Main</mainClass>
            </manifest>
          </archive>
        </configuration>
      </plugin>
    </plugins>
  </build>
</project>
`;

  const dockerfile = `FROM eclipse-temurin:17-jdk-alpine
WORKDIR /app
COPY src ./src
RUN mkdir -p out && javac -encoding UTF-8 -d out src/main/java/com/nujuz/Main.java
EXPOSE 8080
CMD ["java", "-Dfile.encoding=UTF-8", "-cp", "out", "com.nujuz.Main"]
`;

  const readmeTxt = `Nujuz Discord Java Host (Zero-Dependency Java 17+)
=====================================================
يعمل هذا المشروع على أي هوست يدعم Java 17+ (Pterodactyl / VPS / Railway / Render / Docker)
ويفتح لوحة تحكم ويب مباشرة باللغة العربية عبر المتصفح للتحكم في البوت، الروم الصوتي، والنشاطات.

1) التشغيل المباشر بدون مكتبات خارجية:
   javac -encoding UTF-8 -d out src/main/java/com/nujuz/Main.java
   java -Dfile.encoding=UTF-8 -cp out com.nujuz.Main

2) أو عبر Maven:
   mvn package
   java -jar target/nujuz-java-host-1.0.0.jar

3) متغيرات البيئة الاختيارية (Environment Variables):
   PORT=8080                     (أو البورت المخصص من الاستضافة تلقائياً)
   DISCORD_BOT_TOKEN=...         (اختياري: لبدء البوت تلقائياً عند الإقلاع)
   DISCORD_USER_TOKEN=...        (اختياري: لبدء الحساب تلقائياً عند الإقلاع)
   GUILD_ID=${defaultGuild || '123456789012345678'}
   CHANNEL_ID=${defaultChannel || '123456789012345678'}

بعد التشغيل افتح: http://YOUR_SERVER_IP:PORT
`;

  const mainJava = `package com.nujuz;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Nujuz Java 17+ Standalone Discord Automation & Web Dashboard Host.
 * Zero external JAR dependencies: works on any VPS, Pterodactyl, Railway, Render, or Docker host.
 */
public class Main {
    private static final String GATEWAY_URL = "wss://gateway.discord.gg/?v=10&encoding=json";
    private static final HttpClient HTTP = HttpClient.newHttpClient();
    private static final ScheduledExecutorService SCHEDULER = Executors.newScheduledThreadPool(2);
    private static final CopyOnWriteArrayList<String> LOGS = new CopyOnWriteArrayList<>();

    private static volatile String botToken = envOrDefault("DISCORD_BOT_TOKEN", "");
    private static volatile String userToken = envOrDefault("DISCORD_USER_TOKEN", "");
    private static volatile String guildId = envOrDefault("GUILD_ID", "${defaultGuild}");
    private static volatile String channelId = envOrDefault("CHANNEL_ID", "${defaultChannel}");
    private static volatile String onlineStatus = "${defaultStatus}";
    private static volatile String activityName = "${defaultActName}";
    private static volatile String activityDetails = "${defaultActDetails}";
    private static volatile int activityType = ${defaultActType};

    private static volatile GatewayClient botGateway;
    private static volatile GatewayClient userGateway;

    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(envOrDefault("PORT", envOrDefault("SERVER_PORT", "8080")));
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", port), 0);

        server.createContext("/", Main::handleDashboard);
        server.createContext("/api/status", Main::handleStatus);
        server.createContext("/api/connect", Main::handleConnect);
        server.createContext("/api/voice", Main::handleVoice);
        server.createContext("/api/presence", Main::handlePresence);
        server.createContext("/api/disconnect", Main::handleDisconnect);

        server.setExecutor(Executors.newFixedThreadPool(8));
        server.start();
        addLog("تم تشغيل خادم نُجُز جافا بنجاح على المنفذ " + port);

        if (!botToken.isBlank()) {
            connectBot();
        }
        if (!userToken.isBlank()) {
            connectUser();
        }
    }

    private static void connectBot() {
        if (botGateway != null) botGateway.close();
        botGateway = new GatewayClient("Bot", botToken, true);
        botGateway.connect();
    }

    private static void connectUser() {
        if (userGateway != null) userGateway.close();
        userGateway = new GatewayClient("Account", userToken, false);
        userGateway.connect();
    }

    private static void handleDashboard(HttpExchange ex) throws IOException {
        if (!"GET".equalsIgnoreCase(ex.getRequestMethod())) {
            sendText(ex, 405, "Method Not Allowed", "text/plain");
            return;
        }
        sendText(ex, 200, DASHBOARD_HTML, "text/html; charset=utf-8");
    }

    private static void handleStatus(HttpExchange ex) throws IOException {
        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\\"botConnected\\":").append(botGateway != null && botGateway.ready).append(",");
        sb.append("\\"userConnected\\":").append(userGateway != null && userGateway.ready).append(",");
        sb.append("\\"guildId\\":\\"").append(esc(guildId)).append("\\",");
        sb.append("\\"channelId\\":\\"").append(esc(channelId)).append("\\",");
        sb.append("\\"onlineStatus\\":\\"").append(esc(onlineStatus)).append("\\",");
        sb.append("\\"activityName\\":\\"").append(esc(activityName)).append("\\",");
        sb.append("\\"activityType\\":").append(activityType).append(",");
        sb.append("\\"logs\\":[");
        int count = Math.min(LOGS.size(), 25);
        for (int i = 0; i < count; i++) {
            if (i > 0) sb.append(",");
            sb.append("\\"").append(esc(LOGS.get(i))).append("\\"");
        }
        sb.append("]}");
        sendText(ex, 200, sb.toString(), "application/json; charset=utf-8");
    }

    private static void handleConnect(HttpExchange ex) throws IOException {
        Map<String, String> form = readFormBody(ex);
        String bTok = form.getOrDefault("botToken", "").trim();
        String uTok = form.getOrDefault("userToken", "").trim();
        if (!bTok.isEmpty()) {
            botToken = bTok;
            connectBot();
        }
        if (!uTok.isEmpty()) {
            userToken = uTok;
            connectUser();
        }
        sendText(ex, 200, "{\\"ok\\":true}", "application/json");
    }

    private static void handleVoice(HttpExchange ex) throws IOException {
        Map<String, String> form = readFormBody(ex);
        guildId = form.getOrDefault("guildId", guildId).trim();
        channelId = form.getOrDefault("channelId", channelId).trim();
        boolean leave = "1".equals(form.get("leave"));
        String targetChannel = leave ? "null" : "\\"" + esc(channelId) + "\\"";
        String payload = "{\\"op\\":4,\\"d\\":{\\"guild_id\\":\\"" + esc(guildId) + "\\",\\"channel_id\\":" + targetChannel + ",\\"self_mute\\":true,\\"self_deaf\\":true}}";
        if (botGateway != null && botGateway.ready) botGateway.sendRaw(payload);
        if (userGateway != null && userGateway.ready) userGateway.sendRaw(payload);
        addLog(leave ? "تمت مغادرة الروم الصوتي." : "تم تثبيت الدخول في الروم الصوتي: " + channelId);
        sendText(ex, 200, "{\\"ok\\":true}", "application/json");
    }

    private static void handlePresence(HttpExchange ex) throws IOException {
        Map<String, String> form = readFormBody(ex);
        onlineStatus = form.getOrDefault("onlineStatus", onlineStatus);
        activityName = form.getOrDefault("activityName", activityName).trim();
        activityDetails = form.getOrDefault("activityDetails", activityDetails).trim();
        try {
            activityType = Integer.parseInt(form.getOrDefault("activityType", String.valueOf(activityType)));
        } catch (NumberFormatException ignored) {}

        if (userGateway != null && userGateway.ready) userGateway.sendPresence();
        if (botGateway != null && botGateway.ready) botGateway.sendPresence();
        addLog("تم تحديث الحالة إلى: " + activityName + " (" + onlineStatus + ")");
        sendText(ex, 200, "{\\"ok\\":true}", "application/json");
    }

    private static void handleDisconnect(HttpExchange ex) throws IOException {
        if (botGateway != null) botGateway.close();
        if (userGateway != null) userGateway.close();
        botGateway = null;
        userGateway = null;
        addLog("تم فصل اتصالات ديسكورد.");
        sendText(ex, 200, "{\\"ok\\":true}", "application/json");
    }

    private static class GatewayClient implements WebSocket.Listener {
        private final String label;
        private final String token;
        private final boolean isBot;
        private final StringBuilder buffer = new StringBuilder();
        private volatile WebSocket ws;
        private volatile ScheduledFuture<?> hbTask;
        private volatile Long seq = null;
        volatile boolean ready = false;
        private volatile boolean closedByUser = false;

        GatewayClient(String label, String token, boolean isBot) {
            this.label = label;
            this.token = token;
            this.isBot = isBot;
        }

        void connect() {
            HTTP.newWebSocketBuilder()
                .buildAsync(URI.create(GATEWAY_URL), this)
                .thenAccept(socket -> this.ws = socket)
                .exceptionally(err -> {
                    addLog("خطأ اتصال (" + label + "): " + err.getMessage());
                    return null;
                });
        }

        void close() {
            closedByUser = true;
            ready = false;
            if (hbTask != null) hbTask.cancel(true);
            if (ws != null) {
                try { ws.sendClose(WebSocket.NORMAL_CLOSURE, "bye"); } catch (Exception ignored) {}
            }
        }

        void sendRaw(String json) {
            if (ws != null) ws.sendText(json, true);
        }

        void sendPresence() {
            long now = System.currentTimeMillis();
            String act = activityName.isBlank() ? "" :
                "{\\"name\\":\\"" + esc(activityName) + "\\",\\"type\\":" + activityType +
                (activityDetails.isBlank() ? "" : ",\\"details\\":\\"" + esc(activityDetails) + "\\"") +
                ",\\"timestamps\\":{\\"start\\":" + now + "}}";
            String payload = "{\\"op\\":3,\\"d\\":{\\"since\\":null,\\"status\\":\\"" + esc(onlineStatus) +
                "\\",\\"afk\\":false,\\"activities\\":[" + act + "]}}";
            sendRaw(payload);
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            buffer.append(data);
            webSocket.request(1);
            if (!last) return null;
            String msg = buffer.toString();
            buffer.setLength(0);
            handleFrame(msg);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            ready = false;
            if (hbTask != null) hbTask.cancel(true);
            addLog("انقطع اتصال (" + label + ") كود " + statusCode);
            if (!closedByUser) {
                SCHEDULER.schedule(this::connect, 6, TimeUnit.SECONDS);
            }
            return null;
        }

        private void handleFrame(String json) {
            Matcher sm = Pattern.compile("\\"s\\":(\\\\d+)").matcher(json);
            if (sm.find()) seq = Long.parseLong(sm.group(1));

            Matcher opm = Pattern.compile("\\"op\\":(\\\\d+)").matcher(json);
            if (!opm.find()) return;
            int op = Integer.parseInt(opm.group(1));

            if (op == 10) {
                Matcher hbm = Pattern.compile("\\"heartbeat_interval\\":(\\\\d+)").matcher(json);
                long interval = hbm.find() ? Long.parseLong(hbm.group(1)) : 41250L;
                if (hbTask != null) hbTask.cancel(true);
                hbTask = SCHEDULER.scheduleAtFixedRate(
                    () -> sendRaw("{\\"op\\":1,\\"d\\":" + (seq == null ? "null" : seq) + "}"),
                    1000, interval, TimeUnit.MILLISECONDS
                );
                String identify = isBot
                    ? "{\\"op\\":2,\\"d\\":{\\"token\\":\\"" + esc(token) + "\\",\\"intents\\":129,\\"properties\\":{\\"os\\":\\"linux\\",\\"browser\\":\\"nujuz-java\\",\\"device\\":\\"nujuz-java\\"}}}"
                    : "{\\"op\\":2,\\"d\\":{\\"token\\":\\"" + esc(token) + "\\",\\"capabilities\\":30717,\\"properties\\":{\\"os\\":\\"Windows\\",\\"browser\\":\\"Discord Client\\",\\"device\\":\\"\\"},\\"compress\\":false}}";
                sendRaw(identify);
            } else if (op == 0 && json.contains("\\"t\\":\\"READY\\"")) {
                ready = true;
                addLog("اتصال " + label + " جاهز عبر Discord Gateway!");
                sendPresence();
                if (guildId.matches("\\\\d{17,20}") && channelId.matches("\\\\d{17,20}")) {
                    sendRaw("{\\"op\\":4,\\"d\\":{\\"guild_id\\":\\"" + guildId + "\\",\\"channel_id\\":\\"" + channelId + "\\",\\"self_mute\\":true,\\"self_deaf\\":true}}");
                }
            }
        }
    }

    private static void addLog(String text) {
        LOGS.add(0, "[" + Instant.now().toString().substring(11, 19) + "] " + text);
        while (LOGS.size() > 40) LOGS.remove(LOGS.size() - 1);
    }

    private static Map<String, String> readFormBody(HttpExchange ex) throws IOException {
        InputStream is = ex.getRequestBody();
        String body = new String(is.readAllBytes(), StandardCharsets.UTF_8);
        Map<String, String> map = new ConcurrentHashMap<>();
        for (String pair : body.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String k = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
                String v = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
                map.put(k, v);
            }
        }
        return map;
    }

    private static void sendText(HttpExchange ex, int status, String body, String contentType) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", contentType);
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static String envOrDefault(String key, String fallback) {
        String v = System.getenv(key);
        return (v != null && !v.isBlank()) ? v.trim() : fallback;
    }

    private static String esc(String s) {
        if (s == null) return "";
        return s.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"").replace("\\n", " ").replace("\\r", "");
    }

    private static final String DASHBOARD_HTML = """
        <!doctype html>
        <html lang="ar" dir="rtl">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1" />
          <title>نُجُز جافا — لوحة تحكم البوت والحساب</title>
          <style>
            body{margin:0;background:#0B0E14;color:#F1F5F9;font-family:system-ui,-apple-system,sans-serif;padding:24px}
            .wrap{max-width:980px;margin:0 auto;display:grid;gap:20px}
            .card{background:#121722;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:20px}
            h1,h2{margin:0 0 12px;font-size:18px}
            .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
            label{display:block;font-size:12px;color:#94A3B8;margin-bottom:6px}
            input,select{width:100%;box-sizing:border-box;background:#0B0E14;border:1px solid rgba(255,255,255,.12);color:#fff;padding:10px;border-radius:8px;margin-bottom:10px}
            button{background:#5865F2;color:#fff;border:none;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer}
            button.danger{background:#991B1B}
            .status{display:flex;gap:16px;flex-wrap:wrap;font-size:13px}
            .logs{font-family:monospace;font-size:12px;background:#090C11;padding:12px;border-radius:8px;max-height:220px;overflow:auto}
          </style>
        </head>
        <body>
          <div class="wrap">
            <div class="card">
              <h1>لوحة تحكم نُجُز (Java Host 24/7)</h1>
              <div class="status" id="statusBar">جاري التحميل...</div>
            </div>
            <div class="grid">
              <form class="card" onsubmit="postForm(event,'/api/connect')">
                <h2>ربط البوت والحساب</h2>
                <label>توكن البوت (Bot Token)</label>
                <input name="botToken" type="password" placeholder="اختياري أو أدخل التوكن..." />
                <label>توكن الحساب (User Token)</label>
                <input name="userToken" type="password" placeholder="اختياري أو أدخل التوكن..." />
                <button type="submit">تشغيل الاتصال الآن</button>
              </form>
              <form class="card" onsubmit="postForm(event,'/api/voice')">
                <h2>الروم الصوتي الدائم</h2>
                <label>معرف السيرفر (Guild ID)</label>
                <input name="guildId" id="guildId" placeholder="123456789012345678" />
                <label>معرف الروم الصوتي (Channel ID)</label>
                <input name="channelId" id="channelId" placeholder="123456789012345678" />
                <button type="submit">تثبيت الروم الصوتي</button>
              </form>
              <form class="card" onsubmit="postForm(event,'/api/presence')">
                <h2>الحالة والنشاط</h2>
                <label>نوع النشاط</label>
                <select name="activityType">
                  <option value="0">يلعب (Playing)</option>
                  <option value="2">يستمع (Listening)</option>
                  <option value="3">يشاهد (Watching)</option>
                  <option value="1">بث (Streaming)</option>
                  <option value="5">ينافس (Competing)</option>
                </select>
                <label>اسم النشاط</label>
                <input name="activityName" id="activityName" />
                <label>التفاصيل</label>
                <input name="activityDetails" />
                <label>حالة التواجد</label>
                <select name="onlineStatus">
                  <option value="online">متصل</option>
                  <option value="idle">بالخارج</option>
                  <option value="dnd">مشغول</option>
                  <option value="invisible">مخفي</option>
                </select>
                <button type="submit">تفعيل الحالة</button>
              </form>
            </div>
            <div class="card">
              <h2>سجل الخادم المباشر</h2>
              <div class="logs" id="logsBox"></div>
            </div>
          </div>
          <script>
            async function postForm(e, url) {
              e.preventDefault();
              const body = new URLSearchParams(new FormData(e.target)).toString();
              await fetch(url, { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body });
              await refresh();
            }
            async function refresh() {
              const r = await fetch('/api/status');
              const d = await r.json();
              document.getElementById('statusBar').textContent =
                'البوت: ' + (d.botConnected ? 'متصل' : 'غير متصل') +
                ' · الحساب: ' + (d.userConnected ? 'متصل' : 'غير متصل') +
                ' · النشاط: ' + (d.activityName || 'بدون');
              if (!document.getElementById('guildId').value) document.getElementById('guildId').value = d.guildId || '';
              if (!document.getElementById('channelId').value) document.getElementById('channelId').value = d.channelId || '';
              if (!document.getElementById('activityName').value) document.getElementById('activityName').value = d.activityName || '';
              document.getElementById('logsBox').innerHTML = (d.logs || []).map(l => '<div>' + l.replace(/</g,'&lt;') + '</div>').join('');
            }
            refresh();
            setInterval(refresh, 3000);
          </script>
        </body>
        </html>
        """;
}
`;

  return [
    { path: 'src/main/java/com/nujuz/Main.java', content: mainJava },
    { path: 'pom.xml', content: pomXml },
    { path: 'Dockerfile', content: dockerfile },
    { path: 'README.txt', content: readmeTxt },
  ];
}
