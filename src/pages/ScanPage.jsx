import { useEffect, useRef, useState } from 'react';
import { Bug, Camera, ClipboardPaste, ImagePlus, RefreshCw, Video, X } from 'lucide-react';
import {
  cropThumbnailFromBox,
  preparePhotoForIdentify,
} from '../lib/imageUtils.js';
import { auth } from '../lib/firebase.js';
import CheckItemsPopup from '../components/CheckItemsPopup.jsx';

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

  // Debug mode (off by default)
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
          enriched.map((i) => ({ name: i.name, confidence: i.confidence, thumbLen: i.thumbnail?.length }))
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
    <div className="space-y-4">
      <section className="rs-card p-6 text-center sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <div className="w-16" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-[#F3F5F9]">Scan Food</h1>
          <button
            type="button"
            onClick={() => setDebugMode((v) => !v)}
            aria-pressed={debugMode}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              debugMode
                ? 'bg-[#4C8DF6] text-white'
                : 'bg-[#262B36] text-[#98A2B3]'
            }`}
          >
            <Bug size={14} />
            Debug
          </button>
        </div>
        <p className="mt-1 text-sm text-[#98A2B3]">
          Snap a photo of groceries or leftovers and Rasoi-Sakhi will identify them.
        </p>

        {/* Hidden file inputs */}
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

        {/* Live camera preview (laptops / HTTPS) */}
        {cameraOpen && (
          <div className="mt-5 overflow-hidden rounded-[24px] bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-80 w-full object-cover"
            />
            <div className="flex items-center justify-center gap-3 bg-[#F3F5F9] p-3">
              <button
                type="button"
                onClick={captureFromLiveVideo}
                disabled={identifying}
                className="min-h-[44px] cursor-pointer rounded-full bg-[#4C8DF6] px-6 py-2 text-sm font-semibold text-white transition hover:brightness-105"
              >
                Capture
              </button>
              <button
                type="button"
                onClick={stopLiveCamera}
                className="flex min-h-[44px] cursor-pointer items-center gap-1 rounded-full bg-[#2B313D] px-4 py-2 text-sm font-semibold text-white"
              >
                <X size={16} />
                Close
              </button>
            </div>
          </div>
        )}

        {/* Big round Take Photo button */}
        <div className="mt-7 flex flex-col items-center">
          <button
            type="button"
            disabled={identifying}
            onClick={() => cameraInputRef.current?.click()}
            className="flex h-36 w-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#4C8DF6] to-[#6B88F8] text-white shadow-[0_14px_30px_rgba(76,141,246,0.35)] transition active:scale-95 disabled:cursor-wait disabled:opacity-70"
          >
            <Camera size={36} strokeWidth={2} />
            <span className="text-sm font-bold">
              {identifying ? 'Scanning…' : 'Take photo'}
            </span>
          </button>

          {identifying && (
            <p className="mt-4 animate-pulse text-sm font-semibold text-[#4C8DF6]">
              Identifying your food...
            </p>
          )}
        </div>

        {/* Secondary buttons: Live preview (laptop) + Upload photo + Paste photo */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {!cameraOpen && (
            <button
              type="button"
              disabled={identifying}
              onClick={startLiveCamera}
              className="rs-pill-btn flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm text-[#F3F5F9] transition hover:brightness-95"
            >
              <Video size={16} />
              Live camera
            </button>
          )}
          <button
            type="button"
            disabled={identifying}
            onClick={() => uploadInputRef.current?.click()}
            className="rs-pill-btn flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm text-[#F3F5F9] transition hover:brightness-95"
          >
            <ImagePlus size={16} />
            Upload photo
          </button>
          <button
            type="button"
            disabled={identifying}
            onClick={handlePasteButton}
            className="rs-pill-btn flex cursor-pointer items-center gap-2 px-5 py-2.5 text-sm text-[#F3F5F9] transition hover:brightness-95"
          >
            <ClipboardPaste size={16} />
            Paste photo
          </button>
        </div>

        <p className="mt-3 text-xs text-[#98A2B3]">
          Tip: You can also paste an image directly with Cmd+V / Ctrl+V.
        </p>

        {/* Friendly error + Retry */}
        {errorMsg && (
          <div className="mt-5 rounded-2xl bg-[#3A1D20] p-4 text-left text-sm text-[#FF8A80]">
            <p className="font-medium">{errorMsg}</p>
            {lastPrepared && (
              <button
                type="button"
                disabled={identifying}
                onClick={() => identifyPhoto(lastPrepared)}
                className="mt-3 inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.06] px-4 py-1.5 text-xs font-semibold text-[#F3F5F9] shadow-sm transition hover:brightness-95"
              >
                <RefreshCw size={13} />
                Retry
              </button>
            )}
          </div>
        )}

        {/* Debug Panel */}
        {debugMode && (
          <div className="mt-5 space-y-2 rounded-2xl bg-[#F3F5F9] p-4 text-left text-xs text-[#262B36]">
            <div className="font-bold text-[#4C8DF6]">Scan Debug Log</div>
            <div>
              <span className="text-[#6F7A8C]">Image sent:</span>{' '}
              {debugInfo.imageSize || '—'}
            </div>
            <div>
              <span className="text-[#6F7A8C]">/api/identify HTTP:</span>{' '}
              {debugInfo.httpStatus || '—'}
            </div>
            <div>
              <span className="text-[#6F7A8C]">Firebase path:</span>{' '}
              {debugInfo.savePath || (auth?.currentUser ? `/users/${auth.currentUser.uid}/items` : 'Not logged in')}
            </div>
            <div>
              <span className="text-[#6F7A8C]">Save result:</span>{' '}
              {debugInfo.saveResult || '—'}
            </div>
            {debugInfo.error && (
              <div className="text-[#FCA5A5]">
                <span className="text-[#6F7A8C]">Error:</span> {debugInfo.error}
              </div>
            )}
            {debugInfo.rawJson && (
              <div>
                <div className="text-[#6F7A8C]">Gemini raw JSON:</div>
                <pre className="mt-1 max-h-40 overflow-auto rounded-xl bg-black/40 p-2 text-[11px]">
                  {debugInfo.rawJson}
                </pre>
              </div>
            )}
          </div>
        )}
      </section>

      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit rounded-full bg-[#F3F5F9]/90 px-5 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}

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
