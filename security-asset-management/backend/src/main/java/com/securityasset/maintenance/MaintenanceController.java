package com.securityasset.maintenance;

import java.net.URI;
import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/maintenances")
public class MaintenanceController {
    private final MaintenanceService service;

    public MaintenanceController(MaintenanceService service) {
        this.service = service;
    }

    @GetMapping
    public List<Maintenance> list(
            @RequestParam(name = "asset_id", required = false) @Positive Integer assetId,
            @RequestParam(required = false) @Pattern(regexp = "pending|in-progress|done") String status) {
        return service.list(assetId, status);
    }

    @GetMapping("/{id}")
    public Maintenance get(@PathVariable @Positive int id) {
        return service.get(id);
    }

    @PostMapping
    public ResponseEntity<Maintenance> create(@Valid @RequestBody MaintenanceRequest request) {
        Maintenance result = service.create(request);
        return ResponseEntity.created(URI.create("/api/maintenances/" + result.id())).body(result);
    }

    @PutMapping("/{id}")
    public Maintenance update(@PathVariable @Positive int id, @Valid @RequestBody MaintenanceRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable @Positive int id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
