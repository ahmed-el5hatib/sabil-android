package app.sabil.mobile;

import android.content.Context;
import android.content.res.AssetManager;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;

/**
 * Serves the app's own bundle from http://127.0.0.1:<port>.
 *
 * A page loaded from `file://` is an opaque origin, and media will not start
 * from one. A loopback server gives the bundle a normal origin. It binds to the
 * loopback address only, serves nothing but the APK's own assets, and never
 * leaves the device.
 *
 * If this cannot start, the app still opens: the activity falls back to
 * `file://` and says so on screen instead of showing a white page.
 */
final class AssetServer {

  private static final String TAG = "SabilAssets";

  private final Context context;
  private ServerSocket socket;
  private int port = -1;

  AssetServer(Context context) {
    this.context = context;
  }

  /** The port it bound, or -1 when it could not start. */
  int start() {
    try {
      socket = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
      port = socket.getLocalPort();
      Thread thread = new Thread(new Runnable() {
        @Override
        public void run() {
          loop();
        }
      });
      thread.setDaemon(true);
      thread.start();
      Log.i(TAG, "serving assets on http://127.0.0.1:" + port);
      return port;
    } catch (Exception failed) {
      Log.e(TAG, "could not start the asset server", failed);
      port = -1;
      return -1;
    }
  }

  /** Waits until the socket answers, so the page is never loaded into a dead server. */
  boolean ready(int timeoutMs) {
    if (port <= 0) return false;
    long deadline = System.currentTimeMillis() + timeoutMs;
    while (System.currentTimeMillis() < deadline) {
      Socket probe = new Socket();
      try {
        probe.connect(new InetSocketAddress("127.0.0.1", port), 250);
        return true;
      } catch (Exception notYet) {
        try {
          Thread.sleep(50);
        } catch (InterruptedException ignored) {
          return false;
        }
      } finally {
        try {
          probe.close();
        } catch (IOException ignored) {
          // nothing to do
        }
      }
    }
    return false;
  }

  int port() {
    return port;
  }

  void stop() {
    try {
      if (socket != null) socket.close();
    } catch (IOException ignored) {
      // closing a socket that is already gone is not a problem
    }
    port = -1;
  }

  private void loop() {
    while (socket != null && !socket.isClosed()) {
      Socket client = null;
      try {
        client = socket.accept();
        handle(client);
      } catch (Exception ignored) {
        // one bad request must not stop the server
      } finally {
        try {
          if (client != null) client.close();
        } catch (IOException ignored) {
          // nothing to do
        }
      }
    }
  }

  private void handle(Socket client) throws IOException {
    byte[] buffer = new byte[4096];
    int read = client.getInputStream().read(buffer);
    if (read <= 0) return;

    String request = new String(buffer, 0, read, "UTF-8");
    String[] parts = request.split(" ");
    String path = parts.length > 1 ? parts[1] : "/index.html";
    int query = path.indexOf('?');
    if (query >= 0) path = path.substring(0, query);
    if (path.startsWith("/")) path = path.substring(1);
    if (path.isEmpty()) path = "index.html";
    path = URLDecoder.decode(path, "UTF-8");

    byte[] body = null;
    try {
      AssetManager assets = context.getAssets();
      InputStream stream = assets.open("www/" + path);
      body = readAll(stream);
      stream.close();
    } catch (IOException missing) {
      body = null;
    }

    String status = body == null ? "404 Not Found" : "200 OK";
    byte[] payload = body == null ? new byte[0] : body;
    String head = "HTTP/1.1 " + status + "\r\n"
        + "Content-Type: " + mimeOf(path) + "\r\n"
        + "Content-Length: " + payload.length + "\r\n"
        + "Cache-Control: no-store\r\n"
        + "Connection: close\r\n\r\n";

    OutputStream out = client.getOutputStream();
    out.write(head.getBytes("UTF-8"));
    out.write(payload);
    out.flush();
  }

  private static byte[] readAll(InputStream stream) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] chunk = new byte[8192];
    int read;
    while ((read = stream.read(chunk)) != -1) out.write(chunk, 0, read);
    return out.toByteArray();
  }

  private static String mimeOf(String path) {
    if (path.endsWith(".html")) return "text/html; charset=utf-8";
    if (path.endsWith(".js")) return "application/javascript; charset=utf-8";
    if (path.endsWith(".css")) return "text/css; charset=utf-8";
    if (path.endsWith(".json")) return "application/json; charset=utf-8";
    if (path.endsWith(".ttf")) return "font/ttf";
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".svg")) return "image/svg+xml";
    return "application/octet-stream";
  }
}
