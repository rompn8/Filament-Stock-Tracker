package au.peppercase.filament;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.TagLostException;
import android.nfc.tech.MifareClassic;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Reads Bambu Lab spool tags (MIFARE Classic 1K).
 *
 * Each tag's sector keys are derived from its UID with HKDF-SHA256 (published by the Bambu Research Group:
 * https://github.com/Bambu-Research-Group/RFID-Tag-Guide). We read sectors 0–4 (blocks 0–18), which hold the
 * material, colour, weight and spool id, and hand the raw blocks to the web app to decode.
 */
@CapacitorPlugin(name = "BambuNfc")
public class BambuNfcPlugin extends Plugin implements NfcAdapter.ReaderCallback {

    private static final int SECTORS_TO_READ = 5;
    private volatile boolean scanning = false;

    @PluginMethod
    public void status(PluginCall call) {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        JSObject r = new JSObject();
        r.put("nfc", adapter != null);
        r.put("enabled", adapter != null && adapter.isEnabled());
        // Phones without an NXP-compatible NFC chip can't read MIFARE Classic at all.
        r.put("mifareClassic", getContext().getPackageManager().hasSystemFeature("com.nxp.mifare"));
        call.resolve(r);
    }

    @PluginMethod
    public void openNfcSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NFC_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void startScan(PluginCall call) {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (adapter == null) {
            call.reject("This phone has no NFC.", "no_nfc");
            return;
        }
        scanning = true;
        enableReader();
        call.resolve();
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        scanning = false;
        disableReader();
        call.resolve();
    }

    // Reader mode only works while the app is in the foreground; Android drops it on pause.
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (scanning) enableReader();
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (scanning) disableReader();
    }

    private void enableReader() {
        final Activity activity = getActivity();
        final NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity == null || adapter == null) return;
        activity.runOnUiThread(() -> {
            Bundle options = new Bundle();
            options.putInt(NfcAdapter.EXTRA_READER_PRESENCE_CHECK_DELAY, 250);
            adapter.enableReaderMode(
                activity,
                BambuNfcPlugin.this,
                // Listen for every tag type so a tag we can't read still gets a message instead of silence.
                NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F
                    | NfcAdapter.FLAG_READER_NFC_V | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS,
                options
            );
        });
    }

    private void disableReader() {
        final Activity activity = getActivity();
        final NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity == null || adapter == null) return;
        activity.runOnUiThread(() -> {
            try {
                adapter.disableReaderMode(activity);
            } catch (IllegalStateException ignored) {
                // activity not resumed
            }
        });
    }

    @Override
    public void onTagDiscovered(Tag tag) {
        String uid = hex(tag.getId());
        String techs = techNames(tag);
        // Tell the app a tag was seen before trying to read it (diagnostics on the Scan screen).
        JSObject seen = new JSObject();
        seen.put("uid", uid);
        seen.put("techs", techs);
        notifyListeners("tagSeen", seen);
        try {
            JSObject result = new JSObject();
            result.put("uid", uid);
            result.put("techs", techs);
            result.put("blocks", readBambuTag(tag));
            vibrate(40);
            notifyListeners("tag", result);
        } catch (ScanException e) {
            reportError(e.code, e.getMessage(), uid, techs);
        } catch (Exception e) {
            // Anything unexpected (e.g. "tag is out of date" when it moves away mid-read) must not fail silently.
            reportError("unexpected", "Couldn't read the tag (" + e.getClass().getSimpleName() + ") – try again, holding the phone still.", uid, techs);
        }
    }

    private void reportError(String code, String message, String uid, String techs) {
        JSObject err = new JSObject();
        err.put("code", code);
        err.put("message", message);
        err.put("uid", uid);
        err.put("techs", techs);
        vibrate(200);
        notifyListeners("scanError", err);
    }

    private static String techNames(Tag tag) {
        StringBuilder sb = new StringBuilder();
        for (String t : tag.getTechList()) {
            if (sb.length() > 0) sb.append(", ");
            sb.append(t.substring(t.lastIndexOf('.') + 1));
        }
        return sb.toString();
    }

    private JSObject readBambuTag(Tag tag) throws ScanException {
        MifareClassic mfc = MifareClassic.get(tag);
        if (mfc == null) {
            boolean nfcA = Arrays.asList(tag.getTechList()).contains("android.nfc.tech.NfcA");
            boolean supported = getContext().getPackageManager().hasSystemFeature("com.nxp.mifare");
            if (nfcA && !supported) {
                throw new ScanException("unsupported_phone",
                    "This phone's NFC chip can't read MIFARE Classic tags, which Bambu spools use.");
            }
            throw new ScanException("not_bambu", "That tag isn't the MIFARE Classic type Bambu spools use.");
        }
        byte[] keys = deriveKeys(tag.getId());
        JSObject blocks = new JSObject();
        try {
            mfc.connect();
            mfc.setTimeout(1500);
            for (int sector = 0; sector < SECTORS_TO_READ; sector++) {
                byte[] key = Arrays.copyOfRange(keys, sector * 6, sector * 6 + 6);
                if (!mfc.authenticateSectorWithKeyA(sector, key)) {
                    throw new ScanException("not_bambu", "That isn't a Bambu Lab spool tag (its keys don't match).");
                }
                int first = mfc.sectorToBlock(sector);
                for (int i = 0; i < 3; i++) { // the 4th block of each sector holds keys, not data
                    blocks.put(String.valueOf(first + i), hex(mfc.readBlock(first + i)));
                }
            }
            return blocks;
        } catch (TagLostException e) {
            throw new ScanException("tag_lost", "Lost the tag – hold the phone still on the spool's side for a second.");
        } catch (IOException e) {
            throw new ScanException("read_failed", "Couldn't read the tag – try again, holding the phone still.");
        } finally {
            try {
                mfc.close();
            } catch (IOException ignored) {
                // already closed
            }
        }
    }

    // ---------- key derivation: HKDF-SHA256(ikm = UID, salt = master, info = "RFID-A\0"), 16 keys × 6 bytes ----------

    private static final byte[] MASTER = {
        (byte) 0x9a, (byte) 0x75, (byte) 0x9c, (byte) 0xf2, (byte) 0xc4, (byte) 0xf7, (byte) 0xca, (byte) 0xff,
        (byte) 0x22, (byte) 0x2c, (byte) 0xb9, (byte) 0x76, (byte) 0x9b, (byte) 0x41, (byte) 0xbc, (byte) 0x96
    };
    private static final byte[] INFO = "RFID-A\0".getBytes(StandardCharsets.US_ASCII);

    static byte[] deriveKeys(byte[] uid) {
        try {
            javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(MASTER, "HmacSHA256"));
            byte[] prk = mac.doFinal(uid);
            mac.init(new javax.crypto.spec.SecretKeySpec(prk, "HmacSHA256"));
            byte[] out = new byte[96];
            byte[] t = new byte[0];
            int pos = 0;
            for (int i = 1; pos < out.length; i++) {
                mac.update(t);
                mac.update(INFO);
                mac.update((byte) i);
                t = mac.doFinal();
                int n = Math.min(t.length, out.length - pos);
                System.arraycopy(t, 0, out, pos, n);
                pos += n;
            }
            return out;
        } catch (Exception e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02X", b));
        return sb.toString();
    }

    private void vibrate(long ms) {
        try {
            Vibrator v = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(ms);
        } catch (Exception ignored) {
            // vibration is a nicety
        }
    }

    static class ScanException extends Exception {
        final String code;

        ScanException(String code, String message) {
            super(message);
            this.code = code;
        }
    }
}
