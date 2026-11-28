package com.securityasset.asset;

import java.net.URI;
import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/assets")
public class AssetController {
    private final AssetService service;

    public AssetController(AssetService service) {
        this.service = service;
    }

    @GetMapping
    public List<Asset> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    public Asset get(@PathVariable @Positive int id) {
        return service.get(id);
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
