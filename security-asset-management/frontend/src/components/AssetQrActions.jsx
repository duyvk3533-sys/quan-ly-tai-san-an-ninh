import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { getApiError } from '../services/api';

export default function AssetQrActions({ asset }) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(null);

  useEffect(() => {
    setError('');
    setDownloading(false);
    return () => requestRef.current?.abort();
  }, [asset.id, asset.asset_code]);

  async function download() {
    if (requestRef.current && !requestRef.current.signal.aborted) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setDownloading(true);
    setError('');
    try {
      const response = await api.get('/qr', {
        params: { assetCode: asset.asset_code },
        responseType: 'blob',
        headers: { Accept: 'image/png' },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!response.headers['content-type']?.startsWith('image/png')) {
        setError('Máy chủ không trả về ảnh QR hợp lệ.');
        return;
      }
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'asset-' + asset.id + '.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (controller.signal.aborted) return;
      let message = getApiError(err);
      if (err.response?.data instanceof Blob) {
        try {
          const data = JSON.parse(await err.response.data.text());
          message = getApiError({ response: { data } });
        } catch {
          message = 'Không tải được ảnh QR. Vui lòng thử lại.';
        }
      }
      if (!controller.signal.aborted) setError(message);
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        if (!controller.signal.aborted) setDownloading(false);
      }
    }
  }

  return <div>
    <div className="row-actions" style={{ flexWrap: 'wrap' }}>
      <button type="button" className="secondary-button" onClick={download} disabled={downloading} aria-busy={downloading}>
        {downloading ? 'Đang tải QR...' : 'Tải ảnh QR'}
      </button>
      <Link className="secondary-button" to={'/assets/' + asset.id + '/qr/print'}>In mã QR</Link>
    </div>
    {error && <p role="alert" className="feedback feedback-error">{error}</p>}
  </div>;
}
