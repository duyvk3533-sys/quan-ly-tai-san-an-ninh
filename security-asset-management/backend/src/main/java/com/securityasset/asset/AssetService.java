package com.securityasset.asset;

import java.util.List;
import com.securityasset.category.CategoryRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(readOnly = true)
public class AssetService {
    private final AssetRepository repository;
    private final CategoryRepository categories;

    public AssetService(AssetRepository repository, CategoryRepository categories) {
        this.repository = repository;
        this.categories = categories;
    }

    public List<Asset> list(Integer categoryId, String status) {
        return repository.findAll(categoryId, status);
    }

    public Asset get(int id) {
        return repository.findById(id).orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài sản."));
    }

    public Asset getByCode(String assetCode) {
        if (assetCode == null || assetCode.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mã tài sản không được để trống.");
        }
        String code = assetCode.strip();
        if (code.length() > 50) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mã tài sản không được quá 50 ký tự.");
        }
        return repository.findByCode(code).orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài sản có mã này."));
    }

    @Transactional
    public Asset create(AssetRequest request) {
        validateReferences(request);
        return get(repository.insert(request));
    }

    @Transactional
    public Asset update(int id, AssetRequest request) {
        get(id);
        validateReferences(request);
        if (repository.update(id, request) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài sản.");
        }
        return get(id);
    }

    @Transactional
    public void delete(int id) {
        if (repository.delete(id) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tài sản.");
        }
    }

    private void validateReferences(AssetRequest request) {
        if (categories.findById(request.categoryId()).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Danh mục không tồn tại.");
        }
        if (request.assignedUserId() != null && !repository.userExists(request.assignedUserId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Người được phân công không tồn tại.");
        }
    }
}
