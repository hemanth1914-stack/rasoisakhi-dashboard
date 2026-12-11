import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Camera,
  ChevronDown,
  ClipboardPaste,
  ImagePlus,
  RefreshCw,
  Video,
  X,
} from 'lucide-react';
import {
  cropThumbnailFromBox,
  preparePhotoForIdentify,
} from '../lib/imageUtils.js';
import { auth } from '../lib/firebase.js';
import CheckItemsPopup from '../components/CheckItemsPopup.jsx';
import Toast from '../components/Toast.jsx';

export default function ScanPage({ onGoToFoodList }) {
  const cameraInputRef = useRef(null);
  const uploadInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [identifying, setIdentifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastPrepared, setLastPrepared] = useState(null);
  const [foundItems, setFoundItems] = useState([]);
  const [popupOpen, setPopupOpen] = useState(false);
  const [toast, setToast] = useState('');

  const [debugMode, setDebugMode] = useState(false);
  const [debugInfo, setDebugInfo] = useState({
    imageSize: '',
    httpStatus: '',
    rawJson: '',
    error: '',
    savePath: '',
    saveResult: '',
  });

  useEffect(() => {
    return () => stopLiveCamera();
  }, []);

  useEffect(() => {
    function handleWindowPaste(e) {
      if (identifying || popupOpen) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imageItem = items.find((item) => item.type.startsWith('image/'));
      const file = imageItem?.getAsFile() || e.clipboardData?.files?.[0];
      if (!file || !file.type.startsWith('image/')) return;

      e.preventDefault();
      processImageBlob(file);
    }

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [identifying, popupOpen]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  function stopLiveCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }

  async function startLiveCamera() {
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Live camera preview is not supported in this browser. Use "Take photo" or "Upload photo" instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setErrorMsg(
          'Camera permission was denied. Please allow camera access in your browser settings, or use "Upload photo".'
        );
      } else {
        setErrorMsg(
          'Could not open the live camera. You can still use "Take photo" or "Upload photo".'
        );
      }
    }
  }

  async function captureFromLiveVideo() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const maxSide = 1024;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    stopLiveCamera();
    const prepared = await preparePhotoForIdentify(canvas);
    await identifyPhoto(prepared);
  }

  async function processImageBlob(blob) {
    setErrorMsg('');
    try {
      const prepared = await preparePhotoForIdentify(blob);
      await identifyPhoto(prepared);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not process that photo.');
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageBlob(file);
  }

  async function handlePasteButton() {
    setErrorMsg('');
    if (!navigator.clipboard?.read) {
      setErrorMsg(
        'Clipboard button is not supported here. Press Cmd+V (or Ctrl+V) to paste an image directly.'
      );
      return;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          await processImageBlob(blob);
          return;
        }
      }
      setErrorMsg(
        'No image found in your clipboard. Copy a food photo first, then click Paste photo or press Cmd+V / Ctrl+V.'
      );
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        setErrorMsg(
          'Clipboard permission was blocked. Press Cmd+V (or Ctrl+V) anywhere on this page to paste the image.'
        );
      } else {
        setErrorMsg(
          'Could not read from clipboard. Try pressing Cmd+V (or Ctrl+V) instead.'
        );
      }
    }
  }

  async function identifyPhoto(prepared) {
    setLastPrepared(prepared);
    setIdentifying(true);
    setErrorMsg('');

    const sizeLabel = `${prepared.width}x${prepared.height} (${Math.round(
      prepared.byteSize / 1024
    )} KB)`;

    if (debugMode) {
      console.log('[Scan Debug] Prepared image:', sizeLabel);
    }
    setDebugInfo({
      imageSize: sizeLabel,
      httpStatus: 'Sending…',
      rawJson: '',
      error: '',
      savePath: '',
      saveResult: '',
    });

    try {
      const currentUser = auth?.currentUser;
      const idToken = currentUser ? await currentUser.getIdToken() : null;
      if (!idToken) {
        throw new Error('Please log in again.');
      }

      let response;
      try {
        response = await fetch('/api/identify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            imageBase64: prepared.base64,
            mimeType: 'image/jpeg',
          }),
        });
      } catch {
        throw new Error(
          'Network problem: could not reach the server. Check your internet or make sure "npm run dev:all" is running.'
        );
      }

      const rawBodyText = await response.text().catch(() => '');
      let data = {};
      try {
        data = rawBodyText ? JSON.parse(rawBodyText) : {};
      } catch {
        data = {};
      }
      const statusText = `${response.status} ${response.statusText || ''}`.trim();
      const rawJsonText =
        data?.rawJson ||
        (Object.keys(data).length > 0
          ? JSON.stringify(data?.items ?? data, null, 2)
          : rawBodyText);

      if (debugMode) {
        console.log('[Scan Debug] /api/identify HTTP status:', statusText);
        console.log('[Scan Debug] Gemini raw JSON:', rawJsonText);
      }

      setDebugInfo((prev) => ({
        ...prev,
        httpStatus: statusText,
        rawJson: rawJsonText,
      }));

      if (response.status === 401) {
        throw new Error(data?.error || 'Please log in again.');
      }
      if (!response.ok) {
        throw new Error(
          data?.error || `Server error (HTTP ${response.status}). Please retry.`
        );
      }

      const rawItems = Array.isArray(data?.items) ? data.items : [];
      if (rawItems.length === 0) {
        const msg =
          'No food items were found in that photo. Try getting closer with better lighting.';
        setErrorMsg(msg);
        setDebugInfo((prev) => ({ ...prev, error: msg }));
        return;
      }

      const enriched = await Promise.all(
        rawItems.map(async (item) => {
          const thumbnail = await cropThumbnailFromBox(
            prepared.dataUrl,
            item.box_2d,
            112
          );
          const confidence =
            typeof item.confidence === 'number' ? item.confidence : 1;
          return {
            name: item.name || 'Food item',
            category: item.category,
            emoji: item.emoji || '🥗',
            confidence,
            confirmed: confidence >= 0.6,
            estimatedShelfLifeDays: item.estimatedShelfLifeDays,
            thumbnail,
            source: 'camera',
          };
        })
      );

      if (debugMode) {
        console.log(
          '[Scan Debug] Cropped items ready for CheckItemsPopup:',
          enriched.map((i) => ({
            name: i.name,
            confidence: i.confidence,
            thumbLen: i.thumbnail?.length,
          }))
        );
      }

      setFoundItems(enriched);
      setPopupOpen(true);
    } catch (err) {
      const msg = err?.message || 'Something went wrong while identifying food.';
      if (debugMode) {
        console.error('[Scan Debug] Identify error:', msg);
      }
      setErrorMsg(msg);
      setDebugInfo((prev) => ({ ...prev, error: msg }));
    } finally {
      setIdentifying(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="mk-page-title">Scan Food</h1>
          <p className="mt-1 text-[13px] font-medium text-[var(--mk-text-secondary)]">
            Snap, upload, or paste a photo of groceries or leftovers
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDebugMode((v) => !v)}
          aria-pressed={debugMode}
          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[12px] border px-3.5 py-2 text-[13px] font-medium transition ${
            debugMode
              ? 'border-[var(--mk-accent)] bg-[var(--mk-accent-soft)] text-[var(--mk-accent)]'
              : 'border-[var(--mk-border)] bg-[var(--mk-surface)] text-[var(--mk-text-secondary)] hover:bg-[var(--mk-surface-raised)]'
          }`}
        >
          <Bug size={15} strokeWidth={1.75} />
          Debug
        </button>
      </div>

      <section className="mk-card p-6 text-center sm:p-8">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        {cameraOpen && (
          <div className="mb-6 overflow-hidden rounded-[16px] border border-[var(--mk-border-strong)] bg-[var(--mk-bg)]">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-80 w-full object-cover"
            />
            <div className="flex items-center justify-center gap-3 border-t border-[var(--mk-border)] bg-[var(--mk-surface)] p-3">
              <button
                type="button"
                onClick={captureFromLiveVideo}
                disabled={identifying}
                className="mk-btn-primary cursor-pointer px-6 py-2 text-[13px]"
              >
                Capture
              </button>
              <button
                type="button"
                onClick={stopLiveCamera}
                className="mk-btn-outline flex cursor-pointer items-center gap-1.5 px-4 py-2 text-[13px]"
              >
                <X size={16} strokeWidth={1.75} />
                Close
              </button>
            </div>
          </div>
        )}

        {/* Camera viewfinder card with corner brackets */}
        <div className="relative mx-auto max-w-md overflow-hidden rounded-[16px] border border-[var(--mk-border-strong)] bg-[var(--mk-bg)]/85 p-6 sm:p-8">
          {/* Corner brackets */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 left-3 h-6 w-6 rounded-tl-[6px] border-t-2 border-l-2 border-[var(--mk-accent)]/70"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-3 right-3 h-6 w-6 rounded-tr-[6px] border-t-2 border-r-2 border-[var(--mk-accent)]/70"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 h-6 w-6 rounded-bl-[6px] border-b-2 border-l-2 border-[var(--mk-accent)]/70"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 bottom-3 h-6 w-6 rounded-br-[6px] border-r-2 border-b-2 border-[var(--mk-accent)]/70"
          />

          {/* Subtle animated scanning line while identifying */}
          {identifying && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 inset-y-4 overflow-hidden"
            >
              <div className="mk-scan-line h-0.5 w-full bg-[var(--mk-accent)]/80 shadow-[0_0_12px_var(--mk-accent)]" />
            </div>
          )}

          {/* Big round gold shutter button */}
          <div className="relative z-10 flex flex-col items-center py-3">
            <button
              type="button"
              disabled={identifying}
              onClick={() => cameraInputRef.current?.click()}
              className="flex h-32 w-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-full border-4 border-[var(--mk-bg)] bg-[var(--mk-accent)] text-[var(--mk-accent-text)] shadow-[0_0_0_2px_var(--mk-accent)] transition duration-150 hover:brightness-105 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
            >
              <Camera size={32} strokeWidth={1.75} />
              <span className="text-[14px] font-semibold">
                {identifying ? 'Scanning…' : 'Take photo'}
              </span>
            </button>

            {identifying ? (
              <p className="mt-4 animate-pulse text-[13px] font-semibold text-[var(--mk-accent)]">
                Identifying your food...
              </p>
            ) : (
              <p className="mt-4 text-[12px] font-medium text-[var(--mk-text-secondary)]">
                Place food on a plain background in good light.
              </p>
            )}
          </div>
        </div>

        {/* Secondary buttons */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={identifying}
            onClick={() => uploadInputRef.current?.click()}
            className="mk-btn-outline flex cursor-pointer items-center gap-2 px-4 py-2 text-[13px]"
          >
            <ImagePlus size={16} strokeWidth={1.75} />
            Upload photo
          </button>
          {!cameraOpen && (
            <button
              type="button"
              disabled={identifying}
              onClick={startLiveCamera}
              className="mk-btn-outline flex cursor-pointer items-center gap-2 px-4 py-2 text-[13px]"
            >
              <Video size={16} strokeWidth={1.75} />
              Live camera
            </button>
          )}
          <button
            type="button"
            disabled={identifying}
            onClick={handlePasteButton}
            className="mk-btn-outline flex cursor-pointer items-center gap-2 px-4 py-2 text-[13px]"
          >
            <ClipboardPaste size={16} strokeWidth={1.75} />
            Paste photo
          </button>
        </div>

        <p className="mt-3 text-[12px] text-[var(--mk-text-muted)]">
          Tip: You can also paste an image directly with Cmd+V / Ctrl+V.
        </p>

        {/* Friendly error + Retry */}
        {errorMsg && (
          <div className="mt-5 flex flex-wrap items-start justify-between gap-3 rounded-[12px] border border-[var(--mk-status-spoilt)]/30 bg-[var(--mk-status-spoilt-bg)] p-4 text-left text-[13px] text-[var(--mk-status-spoilt)]">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <AlertCircle size={17} strokeWidth={1.75} className="mt-0.5 shrink-0" />
              <p className="font-medium">{errorMsg}</p>
            </div>
            {lastPrepared && (
              <button
                type="button"
                disabled={identifying}
                onClick={() => identifyPhoto(lastPrepared)}
                className="mk-btn-outline inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-3.5 py-1.5 text-[12px]"
              >
                <RefreshCw size={13} strokeWidth={1.75} />
                Retry
              </button>
            )}
          </div>
        )}

        {/* Collapsible Debug Panel */}
        {debugMode && (
          <details
            open
            className="mt-5 rounded-[12px] border border-[var(--mk-border)] bg-[var(--mk-bg)] text-left"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[12px] font-semibold text-[var(--mk-accent)]">
              <span className="flex items-center gap-1.5">
                <Bug size={14} strokeWidth={1.75} />
                Scan Debug Log
              </span>
              <ChevronDown size={15} strokeWidth={1.75} />
            </summary>
            <div className="space-y-1.5 border-t border-[var(--mk-border)] px-4 py-3 font-mono text-[12px] text-[var(--mk-text-secondary)]">
              <div>
                <span className="text-[var(--mk-text-muted)]">Image sent:</span>{' '}
                <span className="tabular-nums">{debugInfo.imageSize || '—'}</span>
              </div>
              <div>
                <span className="text-[var(--mk-text-muted)]">/api/identify HTTP:</span>{' '}
                <span className="tabular-nums">{debugInfo.httpStatus || '—'}</span>
              </div>
              <div className="break-all">
                <span className="text-[var(--mk-text-muted)]">Firebase path:</span>{' '}
                {debugInfo.savePath ||
                  (auth?.currentUser
                    ? `/users/${auth.currentUser.uid}/items`
                    : 'Not logged in')}
              </div>
              <div>
                <span className="text-[var(--mk-text-muted)]">Save result:</span>{' '}
                {debugInfo.saveResult || '—'}
              </div>
              {debugInfo.error && (
                <div className="text-[var(--mk-status-spoilt)]">
                  <span className="text-[var(--mk-text-muted)]">Error:</span>{' '}
                  {debugInfo.error}
                </div>
              )}
              {debugInfo.rawJson && (
                <div>
                  <div className="text-[var(--mk-text-muted)]">Gemini raw JSON:</div>
                  <pre className="mt-1 max-h-40 overflow-auto rounded-[8px] border border-[var(--mk-border)] bg-[var(--mk-surface)] p-2.5 font-mono text-[11px] text-[var(--mk-text-primary)]">
                    {debugInfo.rawJson}
                  </pre>
                </div>
              )}
            </div>
          </details>
        )}
      </section>

      <Toast message={toast} variant="success" onClose={() => setToast('')} />

      <CheckItemsPopup
        open={popupOpen}
        items={foundItems}
        onClose={() => setPopupOpen(false)}
        onSaveDebug={(path, result) => {
          if (debugMode) {
            console.log('[Scan Debug] Firebase save:', path, result);
          }
          setDebugInfo((prev) => ({
            ...prev,
            savePath: path,
            saveResult: result,
          }));
        }}
        onGoToFoodList={() => {
          setPopupOpen(false);
          onGoToFoodList?.();
        }}
        onAddedToShopping={(count) =>
          setToast(`Added ${count} item${count === 1 ? '' : 's'} to shopping list.`)
        }
      />
    </div>
  );
}
