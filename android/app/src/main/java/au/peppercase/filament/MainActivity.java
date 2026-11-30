package au.peppercase.filament;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BambuNfcPlugin.class);
        registerPlugin(LabelReaderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
