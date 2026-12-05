package com.securityasset.qr;

import com.securityasset.asset.Asset;
import com.securityasset.asset.AssetService;
import jakarta.validation.constraints.Positive;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class QrCodeController {
    private final AssetService assets;
    private final QrCodeService qrCodes;

    public QrCodeController(AssetService assets, QrCodeService qrCodes) {
        this.assets = assets;
        this.qrCodes = qrCodes;
    }

    @GetMapping("/assets/{id}/qr")
    public ResponseEntity<byte[]> byId(@PathVariable @Positive int id) {
        return image(assets.get(id));
    }

    @GetMapping("/qr/{assetCode}")
    public ResponseEntity<byte[]> byCode(@PathVariable String assetCode) {
        return image(assets.getByCode(assetCode));
    }

    @GetMapping("/qr")
    public ResponseEntity<byte[]> byCodeQuery(@RequestParam String assetCode) {
        return image(assets.getByCode(assetCode));
    }

    private ResponseEntity<byte[]> image(Asset asset) {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename("asset-" + asset.id() + "-qr.png").build().toString())
                .body(qrCodes.png(asset.qrData()));
    }
}
