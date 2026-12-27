package com.pixonlabs.pixboard;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Timer;
import java.util.TimerTask;
import java.util.regex.Pattern;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Reads an app's internet address. The same rules as src/shared/source.ts and src/desktop/source.ts.
 * It speaks HTTP itself: HttpURLConnection would look the name up again, and would send the app's cookies.
 */
@CapacitorPlugin(name = "WebSource")
public class WebSource extends Plugin {

    private static final int MOST = 1024 * 1024;
    private static final int TIME = 10000;
    private static final Pattern NAME = Pattern.compile("([a-z0-9-]+\\.)+[a-z][a-z0-9-]*");
    private static final Pattern LOCAL = Pattern.compile("(^|\\.)(localhost|local|internal|lan|home\\.arpa)$");
    private static final Pattern TYPE = Pattern.compile("(text/[\\w.+-]+|application/([\\w.-]+\\+)?json)\\s*(;.*)?", Pattern.CASE_INSENSITIVE);

    /** Words for the person, not a fault to report. */
    private static class Refused extends Exception {

        Refused(String why) {
            super(why);
        }
    }

    private static URL address(String text) throws Refused {
        try {
            // Printable and without spaces, so nothing can add a line to the request.
            if (text.length() <= 500 && text.matches("[!-~]+") && !text.contains("\\") && !text.contains("#")) {
                URL url = new URL(text);
                String host = url.getHost().toLowerCase(Locale.ROOT);
                String authority = url.getAuthority().toLowerCase(Locale.ROOT);
                boolean plain = authority.equals(host) || authority.equals(host + ":443");
                if (url.getProtocol().equals("https") && plain && NAME.matcher(host).matches() && !LOCAL.matcher(host).find()) return url;
            }
        } catch (Exception ignored) {}
        throw new Refused("PixBoard cannot read this address");
    }

    private static boolean publicV4(byte[] ip, int at) {
        int a = ip[at] & 255;
        int b = ip[at + 1] & 255;
        int c = ip[at + 2] & 255;
        if (a == 0 || a == 10 || a == 127 || a >= 224) return false;
        if ((a == 100 && b >= 64 && b < 128) || (a == 169 && b == 254) || (a == 172 && b >= 16 && b < 32)) return false;
        if (a == 192 && (b == 168 || (b == 0 && (c == 0 || c == 2)) || (b == 88 && c == 99))) return false;
        return !((a == 198 && (b == 18 || b == 19 || (b == 51 && c == 100))) || (a == 203 && b == 0 && c == 113));
    }

    /** Only out on the internet, never this device or a home or office network. */
    private static boolean isPublic(byte[] ip) {
        // Java already turns IPv4 written as IPv6 into 4 bytes.
        if (ip.length == 4) return publicV4(ip, 0);
        int first = (ip[0] & 255) << 8 | (ip[1] & 255);
        int second = (ip[2] & 255) << 8 | (ip[3] & 255);
        // NAT64, which phone networks use to reach IPv4: judged by the address inside.
        boolean nat = first == 0x64 && second == 0xff9b;
        for (int i = 4; i < 12; i++) nat &= ip[i] == 0;
        if (nat) return publicV4(ip, 12);
        // Only 2000::/3 is the open internet, less the ranges kept for tunnels and examples.
        if ((first & 0xe000) != 0x2000) return false;
        if (first == 0x2001 && (second < 0x200 || second == 0xdb8)) return false;
        return first != 0x2002 && first != 0x3ffe && !(first == 0x3fff && second < 0x1000);
    }

    private static String line(InputStream in) throws IOException, Refused {
        StringBuilder line = new StringBuilder();
        for (int c = in.read(); c != '\n'; c = in.read()) {
            if (c < 0 || line.length() > 8192) throw new Refused("The answer stopped half way");
            if (c != '\r') line.append((char) c);
        }
        return line.toString();
    }

    /** An answer sent in pieces, each after a line with its size. */
    private static byte[] pieces(InputStream in) throws IOException, Refused {
        ByteArrayOutputStream text = new ByteArrayOutputStream();
        while (true) {
            int size;
            try {
                size = Integer.parseInt(line(in).split(";")[0].trim(), 16);
            } catch (NumberFormatException error) {
                throw new Refused("The answer stopped half way");
            }
            if (size == 0) return text.toByteArray();
            if (size < 0 || text.size() + (long) size > MOST) throw new Refused("The answer is too big");
            for (int i = 0; i < size; i++) {
                int c = in.read();
                if (c < 0) throw new Refused("The answer stopped half way");
                text.write(c);
            }
            line(in);
        }
    }

    /** Closed after one answer, which ends when the connection does. */
    private static String get(Socket socket, URL url) throws IOException, Refused {
        String path = url.getFile().startsWith("/") ? url.getFile() : "/" + url.getFile();
        String ask =
            "GET " + path + " HTTP/1.1\r\nHost: " + url.getHost() +
            "\r\nAccept: application/json, text/*\r\nAccept-Encoding: identity\r\nUser-Agent: PixBoard\r\nConnection: close\r\n\r\n";
        socket.getOutputStream().write(ask.getBytes(StandardCharsets.US_ASCII));
        InputStream in = new BufferedInputStream(socket.getInputStream());

        String[] first = line(in).split(" ");
        if (first.length < 2 || !first[0].startsWith("HTTP/") || !first[1].matches("\\d{3}")) throw new Refused("The address did not answer as a website");
        int status = Integer.parseInt(first[1]);
        if (status >= 300 && status < 400) throw new Refused("The address sends you somewhere else");
        if (status != 200) throw new Refused("The address answered with error " + status);
        Map<String, String> headers = new HashMap<>();
        for (String header = line(in); !header.isEmpty(); header = line(in)) {
            int colon = header.indexOf(':');
            if (colon > 0) headers.put(header.substring(0, colon).toLowerCase(Locale.ROOT), header.substring(colon + 1).trim());
            if (headers.size() > 100) throw new Refused("The answer is too big");
        }
        String type = headers.get("content-type");
        if (type == null || !TYPE.matcher(type).matches()) throw new Refused("The address did not answer with text or data");
        String packed = headers.get("content-encoding");
        String sent = headers.get("transfer-encoding");
        if ((sent != null && !sent.equalsIgnoreCase("chunked")) || (packed != null && !packed.equalsIgnoreCase("identity"))) {
            throw new Refused("The answer is packed in a way PixBoard cannot read");
        }

        if (sent != null) return new String(pieces(in), StandardCharsets.UTF_8);
        ByteArrayOutputStream text = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int n;
        while ((n = in.read(chunk)) > 0) {
            if (text.size() + n > MOST) throw new Refused("The answer is too big");
            text.write(chunk, 0, n);
        }
        String length = headers.get("content-length");
        if (length != null && !length.equals(String.valueOf(text.size()))) throw new Refused("The answer stopped half way");
        return new String(text.toByteArray(), StandardCharsets.UTF_8);
    }

    @PluginMethod
    public void read(PluginCall call) {
        String text = call.getString("url", "");
        new Thread(() -> {
            // Closing the socket is what ends a slow answer: a read timeout starts over with every byte.
            Socket[] open = { null };
            boolean[] late = { false };
            Timer timer = new Timer();
            timer.schedule(
                new TimerTask() {
                    @Override
                    public void run() {
                        synchronized (open) {
                            late[0] = true;
                            try {
                                if (open[0] != null) open[0].close();
                            } catch (IOException ignored) {}
                        }
                    }
                },
                TIME
            );
            try {
                URL url = address(text);
                InetAddress[] found = InetAddress.getAllByName(url.getHost());
                for (InetAddress ip : found) if (!isPublic(ip.getAddress())) throw new Refused("The address is not on the public internet");
                // Connects to what was just checked: a second lookup could answer with a home address.
                Socket plain = null;
                IOException why = new IOException("no address");
                for (int i = 0; i < found.length && plain == null; i++) {
                    Socket next = new Socket();
                    synchronized (open) {
                        if (late[0]) throw new Refused("The address took too long");
                        open[0] = next;
                    }
                    try {
                        next.connect(new InetSocketAddress(found[i], 443), TIME / 2);
                        plain = next;
                    } catch (IOException error) {
                        why = error;
                        next.close();
                    }
                }
                if (plain == null) throw why;
                // TLS over that connection, with the certificate checked against the name.
                try (SSLSocket socket = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(plain, url.getHost(), 443, true)) {
                    SSLParameters params = socket.getSSLParameters();
                    params.setEndpointIdentificationAlgorithm("HTTPS");
                    socket.setSSLParameters(params);
                    socket.startHandshake();
                    JSObject result = new JSObject();
                    result.put("text", get(socket, url));
                    // A close made by the timer can look like the end of the answer.
                    synchronized (open) {
                        if (late[0]) throw new Refused("The address took too long");
                    }
                    call.resolve(result);
                }
            } catch (Refused no) {
                call.reject(late[0] ? "The address took too long" : no.getMessage());
            } catch (UnknownHostException error) {
                call.reject("Could not find the address (" + error.getClass().getSimpleName() + ")");
            } catch (Exception error) {
                call.reject(late[0] ? "The address took too long" : "Could not reach the address (" + error.getClass().getSimpleName() + ": " + error.getMessage() + ")");
            } finally {
                timer.cancel();
                try {
                    if (open[0] != null) open[0].close();
                } catch (IOException ignored) {}
            }
        })
            .start();
    }
}
