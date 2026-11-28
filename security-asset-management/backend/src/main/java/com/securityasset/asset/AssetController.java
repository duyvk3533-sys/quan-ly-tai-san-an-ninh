package com.securityasset.asset;

import com.securityasset.qr.QrCodeService;
import java.net.URI;
import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/assets")
public class AssetController {
    private final AssetService service;
    private final QrCodeService qrCodes;

    public AssetController(AssetService service, QrCodeService qrCodes) {
        this.service = service;
        this.qrCodes = qrCodes;
    }

    @GetMapping
    public List<Asset> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    public Asset get(@PathVariable @Positive int id) {
        return service.get(id);
    }

    @GetMapping("/{id}/qr")
    public ResponseEntity<byte[]> qr(@PathVariable @Positive int id) {
        Asset asset = service.get(id);
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename("asset-" + id + "-qr.png").build().toString())
                .body(qrCodes.png(asset.qrData()));
    }

    @PostMapping
    public ResponseEntity<Asset> create(@Valid @RequestBody AssetRequest request) {
        Asset result = service.create(request);
        return ResponseEntity.created(URI.create("/api/assets/" + result.id())).body(result);
    }

    @PutMapping("/{id}")
    public Asset update(@PathVariable @Positive int id, @Valid @RequestBody AssetRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable @Positive int id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
