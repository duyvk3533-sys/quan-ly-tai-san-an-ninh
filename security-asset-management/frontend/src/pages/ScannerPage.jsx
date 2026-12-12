import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import jsQR from 'jsqr';
import api, { apiUrl, getApiError } from '../services/api';

const statusLabels = { active: 'Hoạt động', maintenance: 'Bảo trì', broken: 'Hỏng' };
export default function ScannerPage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('assetCode') || '');
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const cameraStartingRef = useRef(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const requestRef = useRef(null);
  const operationRef = useRef(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false; operationRef.current++;
      requestRef.current?.abort();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  async function lookup(value, operation = ++operationRef.current) {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const assetCode = value.trim();
    if (!assetCode || assetCode.length > 50) {
      setResult(null); setError('Nhập mã tài sản từ 1 đến 50 ký tự.'); setBusy(false); return;
    }
    setBusy(true); setError(''); setResult(null);
    try {
      const { data } = await api.get('/scan', { params: { assetCode }, signal: controller.signal });
      if (!mountedRef.current || operation !== operationRef.current) return;
      setCode(data.asset_code); setResult(data);
      setHistory((old) => [{ code: data.asset_code, name: data.name, time: new Date().toLocaleTimeString('vi-VN') },
        ...old].slice(0, 10));
    } catch (err) {
      if (!controller.signal.aborted && mountedRef.current && operation === operationRef.current) setError(getApiError(err));
    } finally {
      if (mountedRef.current && operation === operationRef.current) setBusy(false);
    }
  }
  useEffect(() => {
    const value = params.get('assetCode');
    if (value) { setCode(value); lookup(value); }
    // URL changes initiate one lookup; requests are cancelled on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  function decode(canvas) {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const qr = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' });
    if (!qr?.data) throw new Error('Không đọc được mã QR trong ảnh. Hãy dùng ảnh rõ và đủ bốn góc mã.');
    return qr.data;
  }
  async function readFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const operation = ++operationRef.current;
    requestRef.current?.abort();
    setBusy(true); setError(''); setResult(null); setPreview('');
    let bitmap;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Ảnh QR tối đa 10 MB.');
      bitmap = await createImageBitmap(file);
      if (operation !== operationRef.current || !mountedRef.current) return;
      const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      setPreview(canvas.toDataURL('image/png'));
      await lookup(decode(canvas), operation);
    } catch (err) {
      if (operation === operationRef.current && mountedRef.current) {
        setError(err.message || 'Không đọc được ảnh QR.'); setBusy(false);
      }
    } finally { bitmap?.close(); }
  }
  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOpen(false);
  }
  async function startCamera() {
    if (cameraStartingRef.current || streamRef.current) return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera cần trình duyệt hỗ trợ và kết nối HTTPS hoặc localhost.'); return;
    }
    cameraStartingRef.current = true; setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (!mountedRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream; videoRef.current.srcObject = stream;
      await videoRef.current.play();
      if (mountedRef.current) { setCameraOpen(true); setPreview(''); }
    } catch {
      if (mountedRef.current) { stopCamera(); setError('Không thể mở camera. Kiểm tra quyền truy cập hoặc tải ảnh QR lên.'); }
    } finally {
      cameraStartingRef.current = false;
      if (mountedRef.current) setCameraStarting(false);
    }
  }
  async function scanFrame() {
    const video = videoRef.current;
    if (!video?.videoWidth) { setError('Camera chưa sẵn sàng.'); return; }
    const operation = ++operationRef.current;
    requestRef.current?.abort();
    setError(''); setResult(null);
    try {
      const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      setPreview(canvas.toDataURL('image/png'));
      await lookup(decode(canvas), operation);
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return <div className="scanner-page">
    <section className="panel">
      <div className="panel-header"><h2>Tra cứu tài sản qua QR</h2></div>
      <form className="asset-form" onSubmit={(event) => { event.preventDefault(); lookup(code); }}>
        <label>Mã tài sản<input disabled={busy} value={code} maxLength="50" required onChange={(e) => setCode(e.target.value)} placeholder="Nhập mã hoặc dùng máy quét QR" /></label>
        <div><button className="primary-button" disabled={busy} type="submit">Tra cứu</button></div>
      </form>
      <div className="qr-inputs"><label>Ảnh QR<input type="file" accept="image/*" onChange={readFile} disabled={busy} /></label>
        <div className="row-actions"><button className="secondary-button" disabled={busy || cameraStarting} onClick={cameraOpen ? stopCamera : startCamera}>{cameraStarting ? 'Đang mở camera...' : cameraOpen ? 'Tắt camera' : 'Bật camera'}</button>
          {cameraOpen && <button className="primary-button" disabled={busy} onClick={scanFrame}>Quét khung hình</button>}</div>
      </div>
      {busy && <p role="status">Đang đọc mã và tra cứu...</p>}
      {error && <p role="alert" className="feedback feedback-error">{error}</p>}
      <video aria-label="Camera quét QR" ref={videoRef} autoPlay muted playsInline className={cameraOpen ? 'qr-camera' : 'hidden-camera'} />
      {preview && <img className="qr-preview" src={preview} alt="Ảnh QR được đọc" />}
    </section>
    {result && <section className="panel" aria-label="Kết quả tra cứu">
      <h2>{result.asset_code}</h2><h3>{result.name}</h3>
      <div className="detail-grid"><div><span>Danh mục</span><strong>{result.category}</strong></div>
        <div><span>Vị trí</span><strong>{result.location || 'Chưa cập nhật'}</strong></div>
        <div><span>Trạng thái</span><strong>{statusLabels[result.status]}</strong></div></div>
      <img className="asset-qr" src={apiUrl(result.qr_code_url) + '?v=' + encodeURIComponent(result.updated_at)} alt={'Mã QR của ' + result.asset_code} />
      <p><Link className="secondary-button" to={'/assets?asset_id=' + result.id}>Xem chi tiết tài sản</Link></p>
    </section>}
    <section className="panel"><h2>Lịch sử tra cứu trong phiên</h2>
      {!history.length ? <p className="muted-text">Chưa có lượt tra cứu thành công.</p> :
        <ul className="scan-history-list">{history.map((item, index) => <li className="scan-history-item" key={index}>
          <div><strong>{item.code}</strong><p>{item.name}</p></div><span>{item.time}</span></li>)}</ul>}
    </section>
  </div>;
}
