package com.securityasset.qr;

import com.securityasset.asset.Asset;
import com.securityasset.asset.AssetService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping({"/api/scan", "/scan"})
public class ScanController {
    private final AssetService assets;

    public ScanController(AssetService assets) {
        this.assets = assets;
    }

    @GetMapping("/{assetCode}")
    public Asset scan(@PathVariable String assetCode) {
        return assets.getByCode(assetCode);
    }

    @GetMapping
    public Asset scanQuery(@RequestParam String assetCode) {
        return assets.getByCode(assetCode);
    }
}
