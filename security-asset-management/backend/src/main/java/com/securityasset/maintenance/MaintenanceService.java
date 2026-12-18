package com.securityasset.maintenance;

import com.securityasset.asset.AssetRepository;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(readOnly = true)
public class MaintenanceService {
    private final MaintenanceRepository repository;
    private final AssetRepository assets;

    public MaintenanceService(MaintenanceRepository repository, AssetRepository assets) {
        this.repository = repository;
        this.assets = assets;
    }

    public List<Maintenance> list(Integer assetId, String status) {
        return repository.findAll(assetId, status);
    }

    public Maintenance get(int id) {
        return repository.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiếu bảo trì."));
    }

    @Transactional
    public Maintenance create(MaintenanceRequest request) {
        validateReferences(request);
        return get(repository.insert(request));
    }

    @Transactional
    public Maintenance update(int id, MaintenanceRequest request) {
        get(id);
        validateReferences(request);
        repository.update(id, request);
        return get(id);
    }

    @Transactional
    public void delete(int id) {
        if (repository.delete(id) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy phiếu bảo trì.");
        }
    }

    private void validateReferences(MaintenanceRequest request) {
        if (assets.findById(request.assetId()).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tài sản không tồn tại.");
        }
        if (request.technicianId() != null && !repository.isActiveTechnician(request.technicianId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Người thực hiện phải là kỹ thuật viên đang hoạt động.");
        }
    }
}
