import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { authedUrl, getApiError } from '../services/api';
import './QrPrintPage.css';

export default function QrPrintPage() {
  const { id } = useParams();
  const [asset, setAsset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setAsset(null);
    setLoading(true);
    setError('');
    setImageReady(false);
    setImageError('');
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) {
      setError('Mã định danh tài sản không hợp lệ.');
      setLoading(false);
      return () => controller.abort();
    }
    api.get('/assets/' + id, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setAsset(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(getApiError(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, revision]);

  function print() {
    if (asset && imageReady && !imageError && !loading && !error) window.print();
  }

  return <section className="qr-print-page panel" aria-label="Tem QR tài sản">
    <div className="print-toolbar">
      <div><h2>Tem QR tài sản</h2><p className="muted-text">Kiểm tra mã và ảnh trước khi in tem.</p></div>
      <div className="row-actions">
        <Link className="secondary-button" to={'/assets?asset_id=' + encodeURIComponent(id)}>Về tài sản</Link>
        <button type="button" className="primary-button" disabled={loading || !imageReady || !!imageError || !!error} onClick={print}>In tem QR</button>
      </div>
    </div>
    {loading && <p role="status">Đang tải tài sản...</p>}
    {error && <div role="alert" className="feedback feedback-error">{error}
      <button type="button" onClick={() => setRevision((v) => v + 1)}>Thử lại</button>
    </div>}
    {!loading && !error && asset && <div className="qr-label">
      <img key={asset.asset_code + ':' + revision}
        src={authedUrl('/api/qr', 'assetCode=' + encodeURIComponent(asset.asset_code))}
        alt={'Mã QR của ' + asset.asset_code}
        onLoad={() => { setImageReady(true); setImageError(''); }}
        onError={() => { setImageReady(false); setImageError('Không tải được ảnh QR. Tài sản có thể đã đổi mã; hãy tải lại.'); }}
      />
      <strong className="qr-label-code">{asset.asset_code}</strong>
      <p>{asset.name}</p>
    </div>}
    {!loading && !error && asset && !imageReady && !imageError && <p className="print-image-status" role="status">Đang tải ảnh QR...</p>}
    {imageError && <div role="alert" className="feedback feedback-error">{imageError}
      <button type="button" onClick={() => setRevision((v) => v + 1)}>Tải lại ảnh QR</button>
    </div>}
  </section>;
}
