package au.peppercase.filament;

import android.net.Uri;

import java.io.File;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.util.List;

/**
 * Reads barcodes and printed text from a photo of a filament label, on the phone (Google ML Kit, no internet).
 * The web app decides which filament it is (src/native/labelMatch.ts).
 */
@CapacitorPlugin(name = "LabelReader")
public class LabelReaderPlugin extends Plugin {

    @PluginMethod
    public void read(PluginCall call) {
        String path = call.getString("path");
        if (path == null || path.isEmpty()) {
            call.reject("No photo to read.");
            return;
        }
        new Thread(() -> {
            BarcodeScanner scanner = null;
            TextRecognizer recognizer = null;
            try {
                // The camera plugin returns a plain file path ("/data/…/photo.jpg"); accept file:// and content:// too.
                Uri uri = path.startsWith("/") ? Uri.fromFile(new File(path)) : Uri.parse(path);
                InputImage image = InputImage.fromFilePath(getContext(), uri);
                scanner = BarcodeScanning.getClient(new BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_ALL_FORMATS).build());
                recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                List<Barcode> codes = Tasks.await(scanner.process(image));
                Text text = Tasks.await(recognizer.process(image));

                JSArray barcodes = new JSArray();
                for (Barcode b : codes) {
                    if (b.getRawValue() == null) continue;
                    JSObject o = new JSObject();
                    o.put("format", formatName(b.getFormat()));
                    o.put("value", b.getRawValue());
                    barcodes.put(o);
                }
                JSObject result = new JSObject();
                result.put("barcodes", barcodes);
                result.put("text", text.getText());
                call.resolve(result);
            } catch (Exception e) {
                String msg = String.valueOf(e.getMessage());
                if (msg.contains("download") || msg.contains("Waiting for")) {
                    call.reject("The label reader is still being set up by Google Play services – try again in a minute (needs internet once).");
                } else {
                    call.reject("Couldn't read the photo (" + e.getClass().getSimpleName() + ").");
                }
            } finally {
                if (scanner != null) scanner.close();
                if (recognizer != null) recognizer.close();
            }
        }).start();
    }

    private static String formatName(int f) {
        switch (f) {
            case Barcode.FORMAT_EAN_13: return "EAN_13";
            case Barcode.FORMAT_EAN_8: return "EAN_8";
            case Barcode.FORMAT_UPC_A: return "UPC_A";
            case Barcode.FORMAT_UPC_E: return "UPC_E";
            case Barcode.FORMAT_CODE_128: return "CODE_128";
            case Barcode.FORMAT_CODE_39: return "CODE_39";
            case Barcode.FORMAT_CODE_93: return "CODE_93";
            case Barcode.FORMAT_ITF: return "ITF";
            case Barcode.FORMAT_CODABAR: return "CODABAR";
            case Barcode.FORMAT_QR_CODE: return "QR_CODE";
            case Barcode.FORMAT_DATA_MATRIX: return "DATA_MATRIX";
            case Barcode.FORMAT_PDF417: return "PDF417";
            case Barcode.FORMAT_AZTEC: return "AZTEC";
            default: return "OTHER";
        }
    }
}
