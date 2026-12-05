<#
.SYNOPSIS
    Regression test luồng tài sản, bộ lọc, sinh/quét mã QR và phiếu bảo trì.

.DESCRIPTION
    Kiểm thử hộp đen (black-box) trên hệ thống đang chạy bằng Docker Compose
    (docker compose --profile fullstack up -d). Mỗi test case có mã trùng với
    tài liệu docs/test-cases.md.

    - Dữ liệu thử nghiệm dùng tiền tố RT-<token> và được dọn sạch khi kết thúc
      (kể cả khi lỗi), số lượng tài sản/phiếu bảo trì được kiểm tra lại sau khi dọn.
    - Ảnh QR trả về qua HTTP được giải mã lại bằng ZXing (lấy từ JAR backend) để
      xác nhận nội dung thật của mã QR.

    Yêu cầu: Docker đang chạy các container security_asset_db và
    security_asset_backend; JDK 11+ (javac) trên máy, nếu không có sẽ dùng image
    Docker maven:3.9.11-eclipse-temurin-21 để giải mã QR.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tests/regression/regression_test.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tests/regression/regression_test.ps1 -ReportPath .\regression-report.md
#>
param(
    [string]$BaseUrl = 'http://localhost:5000',
    [string]$FrontendUrl = 'http://localhost:5173',
    [string]$DbContainer = 'security_asset_db',
    [string]$BackendContainer = 'security_asset_backend',
    [string]$DbPassword = 'rootpassword',
    [string]$ReportPath = ''
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.IO.Compression.FileSystem
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$token = ([guid]::NewGuid().ToString('N')).Substring(0, 6).ToUpperInvariant()
$prefix = "RT-$token"
$work = Join-Path ([IO.Path]::GetTempPath()) "sam-regression-$token"
$qrDir = Join-Path $work 'qr'
New-Item -ItemType Directory -Path $qrDir -Force | Out-Null

$client = New-Object System.Net.Http.HttpClient
$client.Timeout = [TimeSpan]::FromSeconds(20)
$origin = 'http://localhost:5173'

# ---------------------------------------------------------------------------
# Hạ tầng ghi nhận kết quả
# ---------------------------------------------------------------------------
$script:Cases = [ordered]@{}          # Id -> @{ Name; Ok; Notes }
$script:DecodeQueue = New-Object System.Collections.Generic.List[object]

function Add-Result([string]$Id, [string]$Name, [bool]$Ok, [string]$Note = '') {
    if (-not $script:Cases.Contains($Id)) {
        $script:Cases[$Id] = @{ Name = $Name; Ok = $true; Notes = New-Object System.Collections.Generic.List[string] }
    }
    $case = $script:Cases[$Id]
    if (-not $Ok) { $case.Ok = $false }
    if ($Note) { $case.Notes.Add($Note) }
}

function Check([string]$Id, [string]$Name, [scriptblock]$Body) {
    $script:Detail = ''
    try {
        $ok = [bool](& $Body | Select-Object -Last 1)
    } catch {
        $ok = $false
        $script:Detail = 'EXCEPTION: ' + $_.Exception.Message
    }
    Add-Result $Id $Name $ok $script:Detail
    $label = if ($ok) { 'PASS' } else { 'FAIL' }
    $color = if ($ok) { 'Green' } else { 'Red' }
    Write-Host ("[{0}] {1,-7} {2}  {3}" -f $label, $Id, $Name, $script:Detail) -ForegroundColor $color
}

# ---------------------------------------------------------------------------
# Tiện ích HTTP / MySQL / PNG
# ---------------------------------------------------------------------------
function Api([string]$Method, [string]$Path, $Body = $null, [string]$Accept = 'application/json', [string]$Origin = '') {
    $httpMethod = New-Object System.Net.Http.HttpMethod -ArgumentList $Method
    $request = New-Object System.Net.Http.HttpRequestMessage -ArgumentList $httpMethod, ($BaseUrl + $Path)
    [void]$request.Headers.TryAddWithoutValidation('Accept', $Accept)
    if ($Origin) { [void]$request.Headers.TryAddWithoutValidation('Origin', $Origin) }
    if ($null -ne $Body) {
        $json = if ($Body -is [string]) { $Body } else { $Body | ConvertTo-Json -Depth 6 -Compress }
        $request.Content = New-Object System.Net.Http.StringContent -ArgumentList $json, ([Text.Encoding]::UTF8), 'application/json'
    }
    $response = $client.SendAsync($request).GetAwaiter().GetResult()
    $bytes = $response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
    $type = ''
    if ($response.Content.Headers.ContentType) { $type = $response.Content.Headers.ContentType.MediaType }
    $data = $null
    if ($type -like '*json*' -and $bytes.Length -gt 0) {
        $data = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    }
    $headers = @{}
    foreach ($pair in $response.Headers) { $headers[$pair.Key] = ($pair.Value -join ',') }
    foreach ($pair in $response.Content.Headers) { $headers[$pair.Key] = ($pair.Value -join ',') }
    [pscustomobject]@{ Status = [int]$response.StatusCode; Data = $data; Bytes = $bytes; Type = $type; H = $headers }
}

function Sql([string]$Query) {
    $ErrorActionPreference = 'Continue'   # lệnh native ghi stderr không được làm dừng script
    $output = docker exec -e "MYSQL_PWD=$DbPassword" $DbContainer mysql -uroot -N -B --default-character-set=utf8mb4 security_asset_db -e $Query 2>$null
    if ($LASTEXITCODE -ne 0) { throw "MySQL query failed: $Query" }
    ($output | Out-String).Trim()
}

function Ids($Rows) { (@($Rows) | Where-Object { $null -ne $_ } | ForEach-Object { $_.id }) -join ',' }

function Count($Rows) { @(@($Rows) | Where-Object { $null -ne $_ }).Count }

function Png-Size([byte[]]$Bytes) {
    if ($null -eq $Bytes -or $Bytes.Length -lt 24) { return '' }
    $signature = 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
    for ($i = 0; $i -lt 8; $i++) { if ($Bytes[$i] -ne $signature[$i]) { return '' } }
    $width = ([int]$Bytes[16] -shl 24) -bor ([int]$Bytes[17] -shl 16) -bor ([int]$Bytes[18] -shl 8) -bor [int]$Bytes[19]
    $height = ([int]$Bytes[20] -shl 24) -bor ([int]$Bytes[21] -shl 16) -bor ([int]$Bytes[22] -shl 8) -bor [int]$Bytes[23]
    "${width}x${height}"
}

function Queue-Decode([string]$Id, [string]$Name, [byte[]]$Bytes, [string]$Expected) {
    $file = '{0:D4}.png' -f ($script:DecodeQueue.Count + 1)
    [IO.File]::WriteAllBytes((Join-Path $qrDir $file), $Bytes)
    $script:DecodeQueue.Add([pscustomobject]@{ Id = $Id; Name = $Name; File = $file; Expected = $Expected })
}

function Is-StructuredError($Response, [int]$Status) {
    $Response.Status -eq $Status -and $Response.Type -like '*json*' -and $null -ne $Response.Data `
        -and $Response.Data.status -eq $Status -and $Response.Data.message `
        -and -not ($Response.Data.PSObject.Properties.Name -contains 'trace')
}

function Has-Prop($Object, [string]$Name) { $Object.PSObject.Properties.Name -contains $Name }

# ---------------------------------------------------------------------------
# Chuẩn bị: kiểm tra hệ thống & lấy số liệu gốc
# ---------------------------------------------------------------------------
Write-Host "== Regression run $prefix -> $BaseUrl" -ForegroundColor Cyan
try {
    $ping = Api GET '/api/categories'
    if ($ping.Status -ne 200) { throw "HTTP $($ping.Status)" }
} catch {
    Write-Host "Backend chưa sẵn sàng tại $BaseUrl ($($_.Exception.Message)). Hãy chạy: docker compose --profile fullstack up -d" -ForegroundColor Red
    exit 2
}

$baseAssets = [int](Sql 'SELECT COUNT(*) FROM assets')
$baseMaintenances = [int](Sql 'SELECT COUNT(*) FROM maintenances')
$technicianId = [int](Sql "SELECT id FROM users WHERE username='tech_nguyena'")
$staffId = [int](Sql "SELECT id FROM users WHERE username='staff_guard1'")
$adminId = [int](Sql "SELECT id FROM users WHERE username='admin'")

$all = Api GET '/api/assets'
$assets = @($all.Data)
$categories = @((Api GET '/api/categories').Data)
$camCategory = $categories | Where-Object { $_.code -eq 'CAM' } | Select-Object -First 1
$senCategory = $categories | Where-Object { $_.code -eq 'SEN' } | Select-Object -First 1
$camAsset = $assets | Where-Object { $_.asset_code -eq 'CAM-001' } | Select-Object -First 1
$statuses = 'active', 'maintenance', 'broken'
Write-Host "Baseline: $baseAssets tài sản, $baseMaintenances phiếu bảo trì, $($categories.Count) danh mục" -ForegroundColor Cyan

try {
    # =======================================================================
    # A. BỘ LỌC TÀI SẢN
    # =======================================================================
    Check 'FLT-01' 'Lấy toàn bộ tài sản, không lọc' {
        $script:Detail = "HTTP $($all.Status); API=$($assets.Count), DB=$baseAssets"
        $all.Status -eq 200 -and $assets.Count -eq $baseAssets
    }

    Check 'FLT-02' 'Lọc theo từng danh mục (category_id)' {
        $wrong = @()
        foreach ($category in $categories) {
            $r = Api GET "/api/assets?category_id=$($category.id)"
            $expected = Ids ($assets | Where-Object { $_.category_id -eq $category.id })
            if ($r.Status -ne 200 -or (Ids $r.Data) -ne $expected) { $wrong += $category.code }
        }
        $script:Detail = "$($categories.Count) danh mục; sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'FLT-03' 'Lọc theo từng trạng thái (active/maintenance/broken)' {
        $wrong = @(); $counts = @()
        foreach ($status in $statuses) {
            $r = Api GET "/api/assets?status=$status"
            $expected = Ids ($assets | Where-Object { $_.status -eq $status })
            $counts += "$status=$(Count $r.Data)"
            if ($r.Status -ne 200 -or (Ids $r.Data) -ne $expected) { $wrong += $status }
        }
        $script:Detail = "$($counts -join ', '); sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'FLT-04' 'Lọc kết hợp danh mục + trạng thái (AND)' {
        $wrong = @(); $combos = 0
        foreach ($category in $categories) {
            foreach ($status in $statuses) {
                $combos++
                $r = Api GET "/api/assets?category_id=$($category.id)&status=$status"
                $expected = Ids ($assets | Where-Object { $_.category_id -eq $category.id -and $_.status -eq $status })
                if ($r.Status -ne 200 -or (Ids $r.Data) -ne $expected) { $wrong += "$($category.code)/$status" }
            }
        }
        $script:Detail = "$combos tổ hợp; sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'FLT-05' 'Lọc danh mục không tồn tại trả mảng rỗng' {
        $r = Api GET '/api/assets?category_id=2147483647'
        $script:Detail = "HTTP $($r.Status), số dòng=$(Count $r.Data)"
        $r.Status -eq 200 -and (Count $r.Data) -eq 0
    }

    Check 'FLT-06' 'Tham số category_id rỗng được hiểu là không lọc' {
        $r = Api GET '/api/assets?category_id='
        $script:Detail = "HTTP $($r.Status), số dòng=$(Count $r.Data)"
        $r.Status -eq 200 -and (Ids $r.Data) -eq (Ids $assets)
    }

    Check 'FLT-07' 'category_id không hợp lệ trả 400' {
        $wrong = @()
        foreach ($value in '0', '-1', 'abc', '1.5', '2147483648') {
            $r = Api GET "/api/assets?category_id=$value"
            if (-not (Is-StructuredError $r 400)) { $wrong += "$value->$($r.Status)" }
        }
        $script:Detail = "sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'FLT-08' 'status không hợp lệ trả 400 kèm JSON lỗi chuẩn' {
        $wrong = @()
        foreach ($value in 'xyz', 'ACTIVE', 'all', '') {
            $r = Api GET "/api/assets?status=$value"
            if (-not (Is-StructuredError $r 400)) { $wrong += "'$value'->$($r.Status)" }
        }
        $script:Detail = "sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'FLT-09' 'Thứ tự sắp xếp created_at giảm dần, id giảm dần, ổn định' {
        $sorted = $assets | Sort-Object @{ Expression = { $_.created_at }; Descending = $true }, @{ Expression = { $_.id }; Descending = $true }
        $again = Api GET '/api/assets'
        (Ids $sorted) -eq (Ids $assets) -and (Ids $again.Data) -eq (Ids $assets)
    }

    # =======================================================================
    # B. SINH MÃ QR (dữ liệu có sẵn)
    # =======================================================================
    Check 'QR-01' 'Mọi tài sản có qr_data = asset_code và qr_code_url đúng' {
        $wrong = @($assets | Where-Object { $_.qr_data -ne $_.asset_code -or $_.qr_code_url -ne "/api/assets/$($_.id)/qr" })
        $script:Detail = "$($assets.Count) tài sản; sai: [$((@($wrong) | ForEach-Object { $_.asset_code }) -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'QR-02' 'Ảnh QR theo ID: 200, image/png, PNG hợp lệ 320x320' {
        $wrong = @()
        foreach ($asset in $assets) {
            $r = Api GET $asset.qr_code_url $null 'image/png'
            $size = Png-Size $r.Bytes
            if ($r.Status -ne 200 -or $r.Type -ne 'image/png' -or $size -ne '320x320') {
                $wrong += "$($asset.asset_code)($($r.Status),$size)"
            } else {
                Queue-Decode 'QR-03' 'Giải mã ảnh QR của toàn bộ tài sản ra đúng asset_code' $r.Bytes $asset.asset_code
            }
        }
        $script:Detail = "$($assets.Count) ảnh; sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'QR-04' 'Ảnh QR theo mã (path & query), không phân biệt hoa/thường' {
        $byPath = Api GET '/api/qr/cam-001' $null 'image/png'
        $byQuery = Api GET ('/api/qr?assetCode=' + [uri]::EscapeDataString('cam-001')) $null 'image/png'
        $ok = $byPath.Status -eq 200 -and $byPath.Type -eq 'image/png' -and $byQuery.Status -eq 200 -and $byQuery.Type -eq 'image/png'
        if ($ok) {
            Queue-Decode 'QR-04' 'Ảnh QR theo mã (path & query), không phân biệt hoa/thường' $byPath.Bytes 'CAM-001'
            Queue-Decode 'QR-04' 'Ảnh QR theo mã (path & query), không phân biệt hoa/thường' $byQuery.Bytes 'CAM-001'
        }
        $script:Detail = "path=$($byPath.Status), query=$($byQuery.Status)"
        $ok
    }

    Check 'QR-06' 'Header phục vụ tải/in: no-store, inline, tên file asset-{id}-qr.png' {
        $r = Api GET $camAsset.qr_code_url $null 'image/png'
        $cache = [string]$r.H['Cache-Control']
        $disposition = [string]$r.H['Content-Disposition']
        $script:Detail = "Cache-Control=$cache; Content-Disposition=$disposition"
        $cache -match 'no-store' -and $disposition -match 'inline' -and $disposition -match "asset-$($camAsset.id)-qr\.png"
    }

    Check 'QR-07' 'Lỗi sinh QR trả JSON (404/400) dù client yêu cầu image/png' {
        $cases = @(
            @("/api/qr/$prefix-KHONG-TON-TAI", 404),
            @('/api/assets/2147483647/qr', 404),
            @('/api/assets/0/qr', 400),
            @('/api/assets/abc/qr', 400),
            @('/api/qr', 400),
            @('/api/qr?assetCode=', 400),
            @(('/api/qr/' + ('x' * 51)), 400)
        )
        $wrong = @()
        foreach ($case in $cases) {
            $r = Api GET $case[0] $null 'image/png'
            if (-not (Is-StructuredError $r $case[1])) { $wrong += "$($case[0])->$($r.Status)" }
        }
        $script:Detail = "$($cases.Count) trường hợp; sai: [$($wrong -join ', ')]"
        $wrong.Count -eq 0
    }

    Check 'QR-12' 'CORS cho frontend (localhost:5173) trên ảnh QR' {
        $r = Api GET $camAsset.qr_code_url $null 'image/png' $origin
        $script:Detail = "Access-Control-Allow-Origin=$($r.H['Access-Control-Allow-Origin'])"
        $r.Status -eq 200 -and $r.H['Access-Control-Allow-Origin'] -eq $origin
    }

    # =======================================================================
    # C. QUÉT MÃ (tra cứu theo nội dung QR)
    # =======================================================================
    Check 'SCN-01' 'Quét CAM-001 qua /api/scan/{code} trả đúng tài sản' {
        $r = Api GET '/api/scan/CAM-001'
        $script:Detail = "HTTP $($r.Status), id=$($r.Data.id)"
        $r.Status -eq 200 -and $r.Data.id -eq $camAsset.id -and $r.Data.qr_data -eq 'CAM-001' -and $r.Data.category -eq $camCategory.name
    }

    Check 'SCN-02' 'Đường dẫn rút gọn /scan/{code} hoạt động như /api/scan' {
        $r = Api GET '/scan/CAM-001'
        $script:Detail = "HTTP $($r.Status)"
        $r.Status -eq 200 -and $r.Data.id -eq $camAsset.id
    }

    Check 'SCN-03' 'Quét bằng query, cắt khoảng trắng, không phân biệt hoa/thường' {
        $r = Api GET ('/api/scan?assetCode=' + [uri]::EscapeDataString('  cam-001  '))
        $script:Detail = "HTTP $($r.Status), asset_code=$($r.Data.asset_code)"
        $r.Status -eq 200 -and $r.Data.asset_code -eq 'CAM-001'
    }

    Check 'SCN-04' 'Quét mã không tồn tại/rỗng/quá 50 ký tự trả lỗi đúng' {
        $cases = @(
            @("/api/scan/$prefix-KHONG-TON-TAI", 404),
            @('/api/scan', 400),
            @('/api/scan?assetCode=%20', 400),
            @(('/api/scan/' + ('x' * 51)), 400)
        )
        $wrong = @()
        foreach ($case in $cases) {
            $r = Api GET $case[0]
            if (-not (Is-StructuredError $r $case[1])) { $wrong += "$($case[0])->$($r.Status)" }
        }
        $script:Detail = "sai: [$($wrong -join ', ')]"
        $wrong.Count -eq 0
    }

    # =======================================================================
    # D. HỒI QUY LUỒNG TÀI SẢN: tạo -> QR -> quét -> sửa -> lọc -> đổi mã -> xóa
    # =======================================================================
    $code = "$prefix-CAM"
    $createBody = @{ asset_code = $code; name = 'Camera hồi quy'; category_id = $camCategory.id; location = 'Phòng thử nghiệm'; status = 'active'; purchase_price = 1500000 }
    $created = Api POST '/api/assets' $createBody
    $assetId = $created.Data.id
    $assetPath = "/api/assets/$assetId"

    Check 'REG-01' 'Tạo tài sản mới: 201, header Location, dữ liệu lưu đúng' {
        $script:Detail = "HTTP $($created.Status), id=$assetId, Location=$($created.H['Location'])"
        $created.Status -eq 201 -and $created.H['Location'] -like "*$assetPath" -and $created.Data.name -eq 'Camera hồi quy' `
            -and $created.Data.category -eq $camCategory.name -and $created.Data.status -eq 'active'
    }

    Check 'QR-08' 'Tài sản mới được tự động gắn QR (không cần nhập qr_data)' {
        $png = Api GET $created.Data.qr_code_url $null 'image/png'
        $ok = $created.Data.qr_data -eq $code -and $created.Data.qr_code_url -eq "$assetPath/qr" -and $png.Status -eq 200 -and (Png-Size $png.Bytes) -eq '320x320'
        if ($ok) { Queue-Decode 'QR-08' 'Tài sản mới được tự động gắn QR (không cần nhập qr_data)' $png.Bytes $code }
        $script:Detail = "qr_data=$($created.Data.qr_data), qr_code_url=$($created.Data.qr_code_url)"
        $ok
    }

    Check 'QR-13' 'Không cho phép gửi qr_data/qr_code_url (trường chỉ đọc)' {
        $a = Api POST '/api/assets' (@{ asset_code = "$prefix-FORGE"; name = 'x'; category_id = $camCategory.id; qr_data = 'GIA-MAO' })
        $b = Api PUT $assetPath (@{ asset_code = $code; name = 'x'; category_id = $camCategory.id; qr_code_url = '/gia-mao.png' })
        $script:Detail = "POST=$($a.Status), PUT=$($b.Status)"
        (Is-StructuredError $a 400) -and (Is-StructuredError $b 400)
    }

    Check 'SCN-05' 'Quét mã của tài sản vừa tạo trả đúng tài sản' {
        $r = Api GET "/api/scan/$code"
        $script:Detail = "HTTP $($r.Status), id=$($r.Data.id)"
        $r.Status -eq 200 -and $r.Data.id -eq $assetId
    }

    $updateBody = @{ asset_code = $code; name = 'Camera hồi quy (đã sửa)'; category_id = $senCategory.id; location = 'Phòng thử nghiệm 2'; status = 'broken' }
    $updated = Api PUT $assetPath $updateBody

    Check 'REG-02' 'Cập nhật tài sản (PUT) đổi danh mục, trạng thái, vị trí' {
        $script:Detail = "HTTP $($updated.Status), category=$($updated.Data.category), status=$($updated.Data.status)"
        $updated.Status -eq 200 -and $updated.Data.category_id -eq $senCategory.id -and $updated.Data.status -eq 'broken' `
            -and $updated.Data.location -eq 'Phòng thử nghiệm 2' -and $null -eq $updated.Data.purchase_price
    }

    Check 'FLT-10' 'Sau PUT, tài sản chuyển sang đúng nhóm lọc mới' {
        $newFilter = Api GET "/api/assets?category_id=$($senCategory.id)&status=broken"
        $oldFilter = Api GET "/api/assets?category_id=$($camCategory.id)&status=active"
        $inNew = @($newFilter.Data | Where-Object { $_.id -eq $assetId }).Count -eq 1
        $inOld = @($oldFilter.Data | Where-Object { $_.id -eq $assetId }).Count -gt 0
        $onlyMatching = @($newFilter.Data | Where-Object { $_.category_id -ne $senCategory.id -or $_.status -ne 'broken' }).Count -eq 0
        $script:Detail = "trong nhóm mới=$inNew, còn trong nhóm cũ=$inOld"
        $inNew -and -not $inOld -and $onlyMatching
    }

    Check 'SCN-06' 'Kết quả quét phản ánh dữ liệu mới nhất sau khi sửa' {
        $r = Api GET "/api/scan/$code"
        $script:Detail = "status=$($r.Data.status), category=$($r.Data.category)"
        $r.Status -eq 200 -and $r.Data.status -eq 'broken' -and $r.Data.category_id -eq $senCategory.id -and $r.Data.name -eq 'Camera hồi quy (đã sửa)'
    }

    Check 'REG-03' 'PUT bị từ chối không làm thay đổi dữ liệu' {
        $badCategory = Api PUT $assetPath (@{ asset_code = $code; name = 'x'; category_id = 2147483647 })
        $duplicate = Api PUT $assetPath (@{ asset_code = 'CAM-001'; name = 'x'; category_id = $senCategory.id })
        $negative = Api PUT $assetPath (@{ asset_code = $code; name = 'x'; category_id = $senCategory.id; purchase_price = -1 })
        $missingId = Api PUT '/api/assets/2147483647' $updateBody
        $after = Api GET $assetPath
        $script:Detail = "danh mục sai=$($badCategory.Status), trùng mã=$($duplicate.Status), giá âm=$($negative.Status), ID không tồn tại=$($missingId.Status)"
        (Is-StructuredError $badCategory 400) -and (Is-StructuredError $duplicate 409) -and (Is-StructuredError $negative 400) `
            -and (Is-StructuredError $missingId 404) -and $after.Data.name -eq 'Camera hồi quy (đã sửa)' -and $after.Data.asset_code -eq $code
    }

    $newCode = "$prefix-CAM-NEW"
    $renamed = Api PUT $assetPath (@{ asset_code = $newCode; name = 'Camera hồi quy (đổi mã)'; category_id = $senCategory.id; status = 'broken' })

    Check 'QR-09' 'Đổi asset_code: URL ảnh giữ nguyên, QR mới đúng mã mới, mã cũ hết hiệu lực' {
        $png = Api GET "$assetPath/qr" $null 'image/png'
        $oldScan = Api GET "/api/scan/$code"
        $newScan = Api GET "/api/scan/$newCode"
        $ok = $renamed.Status -eq 200 -and $renamed.Data.qr_code_url -eq "$assetPath/qr" -and $renamed.Data.qr_data -eq $newCode `
            -and $png.Status -eq 200 -and $oldScan.Status -eq 404 -and $newScan.Status -eq 200 -and $newScan.Data.id -eq $assetId
        if ($ok) { Queue-Decode 'QR-09' 'Đổi asset_code: URL ảnh giữ nguyên, QR mới đúng mã mới, mã cũ hết hiệu lực' $png.Bytes $newCode }
        $script:Detail = "PUT=$($renamed.Status), quét mã cũ=$($oldScan.Status), quét mã mới=$($newScan.Status)"
        $ok
    }

    Check 'QR-05' 'QR cho mã có tiếng Việt và ký tự đặc biệt (/ ? # % +)' {
        $specialCode = "$prefix/ĐẶC ?#%+"
        $special = Api POST '/api/assets' (@{ asset_code = $specialCode; name = 'QR ký tự đặc biệt'; category_id = $camCategory.id })
        $png = Api GET ('/api/qr?assetCode=' + [uri]::EscapeDataString($specialCode.ToLowerInvariant())) $null 'image/png'
        $scan = Api GET ('/api/scan?assetCode=' + [uri]::EscapeDataString($specialCode.ToLowerInvariant()))
        $ok = $special.Status -eq 201 -and $png.Status -eq 200 -and $scan.Status -eq 200 -and $scan.Data.qr_data -eq $specialCode
        if ($ok) { Queue-Decode 'QR-05' 'QR cho mã có tiếng Việt và ký tự đặc biệt (/ ? # % +)' $png.Bytes $specialCode }
        $deleted = if ($special.Data.id) { (Api DELETE "/api/assets/$($special.Data.id)").Status } else { 'n/a' }
        $script:Detail = "POST=$($special.Status), QR=$($png.Status), quét=$($scan.Status), xóa=$deleted"
        $ok -and $deleted -eq 204
    }

    $deleteResult = Api DELETE $assetPath

    Check 'REG-04' 'Xóa tài sản chưa có phiếu bảo trì: 204, sau đó 404' {
        $after = Api GET $assetPath
        $missing = Api DELETE '/api/assets/2147483647'
        $script:Detail = "DELETE=$($deleteResult.Status), GET sau xóa=$($after.Status), xóa ID không tồn tại=$($missing.Status)"
        $deleteResult.Status -eq 204 -and $deleteResult.Bytes.Length -eq 0 -and (Is-StructuredError $after 404) -and (Is-StructuredError $missing 404)
    }

    Check 'QR-10' 'Tài sản đã xóa: ảnh QR và quét mã đều trả 404' {
        $png = Api GET "$assetPath/qr" $null 'image/png'
        $scan = Api GET "/api/scan/$newCode"
        $script:Detail = "QR=$($png.Status), quét=$($scan.Status)"
        (Is-StructuredError $png 404) -and (Is-StructuredError $scan 404)
    }

    # =======================================================================
    # E. PHIẾU BẢO TRÌ
    # =======================================================================
    $history = @((Api GET '/api/maintenances').Data)

    Check 'MNT-01' 'Danh sách phiếu bảo trì đầy đủ, có thông tin tài sản & kỹ thuật viên' {
        $missing = @($history | Where-Object { -not ((Has-Prop $_ 'asset_code') -and (Has-Prop $_ 'asset_name') -and (Has-Prop $_ 'technician_name')) })
        $script:Detail = "API=$($history.Count), DB=$baseMaintenances"
        $history.Count -eq $baseMaintenances -and $missing.Count -eq 0
    }

    Check 'MNT-02' 'Sắp xếp scheduled_date giảm dần, id giảm dần' {
        $sorted = $history | Sort-Object @{ Expression = { $_.scheduled_date }; Descending = $true }, @{ Expression = { $_.id }; Descending = $true }
        (Ids $sorted) -eq (Ids $history)
    }

    Check 'MNT-03' 'Lọc phiếu theo trạng thái (pending/in-progress/done)' {
        $wrong = @(); $counts = @()
        foreach ($status in 'pending', 'in-progress', 'done') {
            $r = Api GET "/api/maintenances?status=$status"
            $counts += "$status=$(Count $r.Data)"
            if ($r.Status -ne 200 -or (Ids $r.Data) -ne (Ids ($history | Where-Object { $_.status -eq $status }))) { $wrong += $status }
        }
        $script:Detail = "$($counts -join ', '); sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'MNT-04' 'Lọc phiếu theo tài sản, kết hợp trạng thái, tài sản không tồn tại' {
        $firstAsset = $history[0].asset_id
        $byAsset = Api GET "/api/maintenances?asset_id=$firstAsset"
        $combined = Api GET "/api/maintenances?asset_id=$firstAsset&status=done"
        $none = Api GET '/api/maintenances?asset_id=2147483647'
        $empty = Api GET '/api/maintenances?asset_id='
        $script:Detail = "asset_id=$firstAsset -> $(Count $byAsset.Data) phiếu"
        (Ids $byAsset.Data) -eq (Ids ($history | Where-Object { $_.asset_id -eq $firstAsset })) `
            -and (Ids $combined.Data) -eq (Ids ($history | Where-Object { $_.asset_id -eq $firstAsset -and $_.status -eq 'done' })) `
            -and $none.Status -eq 200 -and (Count $none.Data) -eq 0 -and (Ids $empty.Data) -eq (Ids $history)
    }

    Check 'MNT-05' 'Tham số lọc phiếu không hợp lệ trả 400' {
        $wrong = @()
        foreach ($query in 'asset_id=0', 'asset_id=-1', 'asset_id=abc', 'asset_id=1.5', 'status=active', 'status=DONE', 'status=') {
            $r = Api GET "/api/maintenances?$query"
            if (-not (Is-StructuredError $r 400)) { $wrong += "$query->$($r.Status)" }
        }
        $script:Detail = "sai: [$($wrong -join ', ')]"
        $wrong.Count -eq 0
    }

    Check 'MNT-06' 'Xem chi tiết phiếu; ID không tồn tại 404, ID sai 400' {
        $detail = Api GET "/api/maintenances/$($history[0].id)"
        $missing = Api GET '/api/maintenances/2147483647'
        $zero = Api GET '/api/maintenances/0'
        $text = Api GET '/api/maintenances/abc'
        $script:Detail = "chi tiết=$($detail.Status), không tồn tại=$($missing.Status), 0=$($zero.Status), abc=$($text.Status)"
        $detail.Status -eq 200 -and $detail.Data.maintenance_code -eq $history[0].maintenance_code `
            -and (Is-StructuredError $missing 404) -and (Is-StructuredError $zero 400) -and (Is-StructuredError $text 400)
    }

    # Tài sản riêng cho phiếu bảo trì thử nghiệm (được dọn bằng SQL khi kết thúc)
    $mAsset = (Api POST '/api/assets' (@{ asset_code = "$prefix-MNT"; name = 'Thiết bị thử bảo trì'; category_id = $camCategory.id; status = 'active' })).Data

    $minimal = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-M1"; asset_id = $mAsset.id; title = 'Kiểm tra định kỳ'; scheduled_date = '2026-12-10' })
    Check 'MNT-07' 'Tạo phiếu tối thiểu: 201, Location, giá trị mặc định' {
        $m = $minimal.Data
        $script:Detail = "HTTP $($minimal.Status), status=$($m.status), type=$($m.maintenance_type), cost=$($m.cost)"
        $minimal.Status -eq 201 -and $minimal.H['Location'] -like "*/api/maintenances/$($m.id)" -and $m.status -eq 'pending' `
            -and $m.maintenance_type -eq 'routine' -and $m.cost -eq 0 -and $null -eq $m.technician_id -and $m.asset_code -eq $mAsset.asset_code
    }

    $full = Api POST '/api/maintenances' (@{
        maintenance_code = "$prefix-M2"; asset_id = $mAsset.id; technician_id = $technicianId; title = 'Thay linh kiện';
        maintenance_type = 'repair'; scheduled_date = '2026-12-11'; status = 'in-progress'; cost = 250000.5;
        notes = 'Ghi chú thử'; service_provider = 'Đội kỹ thuật nội bộ'
    })
    Check 'MNT-08' 'Tạo phiếu đầy đủ có kỹ thuật viên, trả về tên kỹ thuật viên' {
        $m = $full.Data
        $script:Detail = "HTTP $($full.Status), technician_name=$($m.technician_name), cost=$($m.cost)"
        $full.Status -eq 201 -and $m.technician_id -eq $technicianId -and $m.technician_name -and $m.maintenance_type -eq 'repair' `
            -and $m.status -eq 'in-progress' -and [decimal]$m.cost -eq [decimal]'250000.5'
    }

    Check 'MNT-09' 'Quy tắc hoàn tất: done bắt buộc completed_date và ngược lại' {
        $doneNoDate = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-M3X"; asset_id = $mAsset.id; title = 't'; scheduled_date = '2026-12-12'; status = 'done' })
        $doneDate = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-M3"; asset_id = $mAsset.id; title = 't'; scheduled_date = '2026-12-12'; status = 'done'; completed_date = '2026-12-12'; result = 'Hoạt động bình thường' })
        $pendingDate = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-M4X"; asset_id = $mAsset.id; title = 't'; scheduled_date = '2026-12-12'; status = 'pending'; completed_date = '2026-12-12' })
        $script:Detail = "done thiếu ngày=$($doneNoDate.Status), done có ngày=$($doneDate.Status), pending có ngày=$($pendingDate.Status)"
        (Is-StructuredError $doneNoDate 400) -and $doneDate.Status -eq 201 -and $doneDate.Data.completed_date -eq '2026-12-12' -and (Is-StructuredError $pendingDate 400)
    }

    Check 'MNT-10' 'Người thực hiện phải là kỹ thuật viên đang hoạt động' {
        $wrong = @()
        foreach ($id in $staffId, $adminId, 2147483647) {
            $r = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-T$id"; asset_id = $mAsset.id; technician_id = $id; title = 't'; scheduled_date = '2026-12-12' })
            if (-not (Is-StructuredError $r 400)) { $wrong += "$id->$($r.Status)" }
        }
        $script:Detail = "staff/admin/không tồn tại; sai: [$($wrong -join ',')]"
        $wrong.Count -eq 0
    }

    Check 'MNT-11' 'Tài sản không tồn tại trả 400' {
        $r = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-NA"; asset_id = 2147483647; title = 't'; scheduled_date = '2026-12-12' })
        $script:Detail = "HTTP $($r.Status)"
        Is-StructuredError $r 400
    }

    Check 'MNT-12' 'Trùng maintenance_code (không phân biệt hoa/thường, khoảng trắng) trả 409' {
        $lower = Api POST '/api/maintenances' (@{ maintenance_code = "$prefix-M1".ToLowerInvariant(); asset_id = $mAsset.id; title = 't'; scheduled_date = '2026-12-12' })
        $spaced = Api POST '/api/maintenances' (@{ maintenance_code = "  $prefix-M1  "; asset_id = $mAsset.id; title = 't'; scheduled_date = '2026-12-12' })
        $script:Detail = "chữ thường=$($lower.Status), có khoảng trắng=$($spaced.Status)"
        (Is-StructuredError $lower 409) -and (Is-StructuredError $spaced 409)
    }

    Check 'MNT-13' 'Validation dữ liệu phiếu (tiêu đề, loại, trạng thái, chi phí, ngày, trường lạ)' {
        $base = @{ maintenance_code = "$prefix-V"; asset_id = $mAsset.id; title = 'Hợp lệ'; scheduled_date = '2026-12-12' }
        $cases = @(
            @('tiêu đề rỗng', @{ title = '   ' }),
            @('loại sai', @{ maintenance_type = 'cleaning' }),
            @('trạng thái sai', @{ status = 'closed' }),
            @('chi phí âm', @{ cost = -1 }),
            @('chi phí 3 số lẻ', @{ cost = 1.234 }),
            @('ngày không tồn tại', @{ scheduled_date = '2026-02-30' }),
            @('trường lạ', @{ unexpected_field = $true })
        )
        $wrong = @(); $i = 0
        foreach ($case in $cases) {
            $i++
            $body = $base.Clone(); $body.maintenance_code = "$prefix-V$i"
            foreach ($key in $case[1].Keys) { $body[$key] = $case[1][$key] }
            $r = Api POST '/api/maintenances' $body
            if (-not (Is-StructuredError $r 400)) { $wrong += "$($case[0])->$($r.Status)" }
        }
        $noDate = $base.Clone(); $noDate.maintenance_code = "$prefix-V0"; $noDate.Remove('scheduled_date')
        $r = Api POST '/api/maintenances' $noDate
        if (-not (Is-StructuredError $r 400)) { $wrong += "thiếu ngày->$($r.Status)" }
        $script:Detail = "$($cases.Count + 1) trường hợp; sai: [$($wrong -join ', ')]"
        $wrong.Count -eq 0
    }

    Check 'MNT-14' 'Phiếu mới xuất hiện khi lọc theo tài sản (lịch sử bảo trì)' {
        $r = Api GET "/api/maintenances?asset_id=$($mAsset.id)"
        $codes = (@($r.Data) | ForEach-Object { $_.maintenance_code }) -join ','
        $script:Detail = "phiếu: $codes"
        (Count $r.Data) -eq 3 -and $codes -eq "$prefix-M3,$prefix-M2,$prefix-M1"
    }

    Check 'MNT-15' 'Tạo phiếu không tự đổi trạng thái tài sản' {
        $r = Api GET "/api/assets/$($mAsset.id)"
        $script:Detail = "status=$($r.Data.status)"
        $r.Data.status -eq 'active'
    }

    Check 'MNT-16' 'Không xóa được tài sản đã có lịch sử bảo trì (409), phiếu được giữ nguyên' {
        $delete = Api DELETE "/api/assets/$($mAsset.id)"
        $still = Api GET "/api/maintenances/$($minimal.Data.id)"
        $seed = Api DELETE "/api/assets/$($camAsset.id)"
        $script:Detail = "xóa tài sản thử=$($delete.Status), xóa CAM-001=$($seed.Status), phiếu còn=$($still.Status)"
        (Is-StructuredError $delete 409) -and (Is-StructuredError $seed 409) -and $still.Status -eq 200
    }

    # =======================================================================
    # F. TÍCH HỢP FRONTEND
    # =======================================================================
    Check 'REG-05' 'Frontend chạy và API cho phép CORS từ localhost:5173' {
        $frontendStatus = 0
        try { $frontendStatus = (Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 15).StatusCode } catch { $frontendStatus = 0 }
        $cors = Api GET '/api/assets' $null 'application/json' $origin
        $untrusted = Api GET '/api/assets' $null 'application/json' 'http://untrusted.invalid'
        $script:Detail = "frontend=$frontendStatus, ACAO=$($cors.H['Access-Control-Allow-Origin']), origin lạ bị chặn=$(-not $untrusted.H.ContainsKey('Access-Control-Allow-Origin'))"
        $frontendStatus -eq 200 -and $cors.H['Access-Control-Allow-Origin'] -eq $origin -and -not $untrusted.H.ContainsKey('Access-Control-Allow-Origin')
    }
}
finally {
    # Dọn dữ liệu thử nghiệm (phiếu bảo trì không có API xóa nên dọn trực tiếp bằng SQL)
    try {
        Sql "DELETE FROM maintenances WHERE maintenance_code LIKE '$prefix%'" | Out-Null
        Sql "DELETE FROM assets WHERE asset_code LIKE '$prefix%'" | Out-Null
        Write-Host "Đã dọn dữ liệu thử nghiệm $prefix" -ForegroundColor Cyan
    } catch {
        Write-Host "Không dọn được dữ liệu thử nghiệm: $($_.Exception.Message)" -ForegroundColor Red
    }
}

Check 'REG-06' 'Sau khi chạy: dữ liệu gốc nguyên vẹn, không còn dữ liệu thử' {
    $assetsAfter = [int](Sql 'SELECT COUNT(*) FROM assets')
    $maintenancesAfter = [int](Sql 'SELECT COUNT(*) FROM maintenances')
    $cam = Api GET '/api/scan/CAM-001'
    $script:Detail = "tài sản $baseAssets->$assetsAfter, phiếu $baseMaintenances->$maintenancesAfter"
    $assetsAfter -eq $baseAssets -and $maintenancesAfter -eq $baseMaintenances -and $cam.Data.name -eq $camAsset.name -and $cam.Data.status -eq $camAsset.status
}

# ---------------------------------------------------------------------------
# Giải mã QR thật bằng ZXing (lấy thư viện từ JAR backend)
# ---------------------------------------------------------------------------
if ($script:DecodeQueue.Count -gt 0) {
    Write-Host "Giải mã $($script:DecodeQueue.Count) ảnh QR bằng ZXing..." -ForegroundColor Cyan
    $decoded = @{}
    $decodeError = ''
    $ErrorActionPreference = 'Continue'   # docker/javac/java có thể ghi thông tin ra stderr
    try {
        docker cp "${BackendContainer}:/app/app.jar" (Join-Path $work 'app.jar') 2>$null | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Không copy được app.jar từ container backend' }
        $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $work 'app.jar'))
        try {
            $entry = $zip.Entries | Where-Object { $_.FullName -like 'BOOT-INF/lib/core-*.jar' } | Select-Object -First 1
            if (-not $entry) { throw 'Không tìm thấy thư viện ZXing trong app.jar' }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $work 'zxing-core.jar'), $true)
        } finally { $zip.Dispose() }
        Copy-Item (Join-Path $PSScriptRoot 'DecodeQrBatch.java') $work

        $lines = $null
        if (Get-Command javac -ErrorAction SilentlyContinue) {
            Push-Location $work
            try {
                javac -cp zxing-core.jar -d . DecodeQrBatch.java 2>$null
                if ($LASTEXITCODE -eq 0) { $lines = java -cp ".;zxing-core.jar" DecodeQrBatch $qrDir }
            } finally { Pop-Location }
        }
        if ($null -eq $lines) {
            $lines = docker run --rm -v "${work}:/w" maven:3.9.11-eclipse-temurin-21 java -cp /w/zxing-core.jar /w/DecodeQrBatch.java /w/qr
        }
        foreach ($line in $lines) {
            $parts = ([string]$line).Split(' ')
            if ($parts.Length -ge 3 -and $parts[1] -eq 'OK') {
                $decoded[$parts[0]] = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[2]))
            } elseif ($parts.Length -ge 2) {
                $decoded[$parts[0]] = "<$($parts[1]) $($parts[2])>"
            }
        }
    } catch {
        $decodeError = $_.Exception.Message
    }

    foreach ($group in ($script:DecodeQueue | Group-Object Id)) {
        $wrong = @()
        foreach ($item in $group.Group) {
            $actual = $decoded[$item.File]
            if ($actual -ne $item.Expected) { $wrong += "$($item.Expected)=>'$actual'" }
        }
        $ok = (-not $decodeError) -and $wrong.Count -eq 0
        $note = if ($decodeError) { "Không giải mã được: $decodeError" } else { "giải mã $($group.Count) ảnh; sai: [$($wrong -join ', ')]" }
        Add-Result $group.Name $group.Group[0].Name $ok $note
        $label = if ($ok) { 'PASS' } else { 'FAIL' }
        $color = if ($ok) { 'Green' } else { 'Red' }
        Write-Host ("[{0}] {1,-7} (giải mã) {2}  {3}" -f $label, $group.Name, $group.Group[0].Name, $note) -ForegroundColor $color
    }
}

# ---------------------------------------------------------------------------
# Tổng hợp & báo cáo
# ---------------------------------------------------------------------------
$order = 'FLT', 'QR', 'SCN', 'MNT', 'REG'
$rows = $script:Cases.Keys | Sort-Object @{ Expression = { [array]::IndexOf($order, $_.Split('-')[0]) } }, @{ Expression = { [int]($_.Split('-')[1]) } }
$passed = @($rows | Where-Object { $script:Cases[$_].Ok }).Count
$total = @($rows).Count
$failed = $total - $passed

$summaryColor = if ($failed -eq 0) { 'Green' } else { 'Red' }
Write-Host ''
Write-Host "TỔNG KẾT: $passed/$total test case PASS, $failed FAIL" -ForegroundColor $summaryColor

if (-not $ReportPath) { $ReportPath = Join-Path $work 'regression-report.md' }
$report = New-Object System.Text.StringBuilder
[void]$report.AppendLine('# Báo cáo Regression Test — Quản lý tài sản an ninh')
[void]$report.AppendLine('')
[void]$report.AppendLine("- Thời gian chạy: $(Get-Date -Format 'dd/MM/yyyy HH:mm:ss')")
[void]$report.AppendLine("- Backend: $BaseUrl — Frontend: $FrontendUrl")
[void]$report.AppendLine("- Mã lượt chạy (tiền tố dữ liệu thử): ``$prefix``")
[void]$report.AppendLine("- Dữ liệu gốc: $baseAssets tài sản, $baseMaintenances phiếu bảo trì")
[void]$report.AppendLine("- **Kết quả: $passed/$total PASS, $failed FAIL**")
[void]$report.AppendLine('')
[void]$report.AppendLine('| Mã TC | Test case | Kết quả | Chi tiết |')
[void]$report.AppendLine('| --- | --- | --- | --- |')
foreach ($id in $rows) {
    $case = $script:Cases[$id]
    $result = if ($case.Ok) { 'PASS' } else { '**FAIL**' }
    $notes = ($case.Notes -join '; ').Replace('|', '\|')
    [void]$report.AppendLine("| $id | $($case.Name) | $result | $notes |")
}
[IO.File]::WriteAllText($ReportPath, $report.ToString(), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Báo cáo: $ReportPath" -ForegroundColor Cyan

$client.Dispose()
if ($failed -gt 0) { exit 1 } else { exit 0 }
