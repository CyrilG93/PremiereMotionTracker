(function (root) {
  "use strict";

  // Keep experimental mask tracking unavailable until testing resumes.
  const MASK_TRACKING_ENABLED = false;

  const state = {
    language: "en",
    source: null,
    media: null,
    range: null,
    preview: null,
    nativePreview: null,
    previewVideo: null,
    videoUnavailable: false,
    trackingPreview: null,
    previewFrameIndex: 0,
    previewActiveBuffer: "a",
    previewPaintRequest: 0,
    previewPlaying: false,
    previewBuildCount: 0,
    previewBuildTotal: 0,
    previewSkipRequested: false,
    previewGenerationSkipped: false,
    previewGenerationDeferred: false,
    previewGenerationConfirmed: false,
    correction: null,
    confidenceThreshold: 0.65,
    searchRadius: 10,
    surfaceFeatureCount: 240,
    trackingMode: "point",
    twoPointRotation: true,
    twoPointScale: true,
    referencePoint: null,
    referenceCorners: [],
    referenceSeconds: 0,
    tracking: null,
    liveSamples: [],
    analysisTaskId: "",
    analysisSampleIndex: 0,
    analysisTotalFrames: 0,
    preparationTotalFrames: 0,
    cancelRequested: false,
    busy: false,
    operation: "",
    log: ["Prototype ready. Capture the source clip first."]
  };
  // Track the announcement in memory so rerenders do not reopen a dismissed dialog.
  let releaseMessageVisible = false;
  let previewPlaybackTimer = null;
  let previewScrubTimer = null;
  let updateCheckStarted = false;
  let updateState = { available: false, checking: false, latestVersion: "", downloadUrl: "", platformLabel: "", error: "" };
  // Keep the product URL in one place so the header badge always opens the public Motion Tracker page.
  const productPageUrl = "https://www.cyrilplugin.com/extensions/motion-tracker";
  // Keep the release lookup alongside the product page so update downloads stay on the official repository.
  const githubRepo = "CyrilG93/PremiereMotionTracker";

  // Keep the visible panel wording separate from technical diagnostics and default to English.
  const translations = {
    en: {
      releaseTitle: "What’s new",
      releaseClose: "Close",
      releaseEmpty: "No message is available for this version.",
      noClip: "No source clip",
      noMedia: "Video metadata not read",
      sourceClip: "Clip to analyze",
      capturePrepare: "Prepare tracking",
      stopPreparation: "Stop preparing",
      stoppingPreparation: "Stopping preparation…",
      chooseSourceFile: "Choose source file…",
      sourceUsesProxy: "Premiere did not expose the original path; the attached proxy will be analyzed.",
      sourcePathUnavailable: "Premiere did not expose a usable media path. Choose the original source file to continue.",
      video: "Video",
      selectCapture: "Select and capture the clip to analyze.",
      preparingSource: "Preparing source preview… {percent}%",
      analysisRunning: "Analysis in progress… {percent}%",
      liveProgress: "Analyzing {count} frames…",
      analysisReady: "{count} frames analyzed · {uncertain} uncertain. Review them before applying.",
      inImageLoaded: "In-point image loaded. Click the image to place the tracking point.",
      directVideoLoaded: "Original source video ready. Click the video to place the tracking point.",
      sourceReady: "Selection confirmed. The OpenCV engine is the next milestone.",
      trackingMode: "Tracking mode",
      pointMode: "1 point",
      surfaceMode: "Surface",
      twoPointMode: "2 points",
      maskMode: "Mask tracking",
      maskQuickStart: "Track selected mask",
      maskHelp: "Track an Opacity mask in Premiere, then hide all other video tracks before analysis.",
      twoPointHelp: "Select two distinct points, then drag the handles to adjust them.",
      twoPointReview: "Review both points. Reset the selection to choose new points.",
      twoPointApplyHelp: "Apply Position and the selected rotation and scale to Transform.",
      twoPointRotation: "Rotation",
      twoPointScale: "Scale",
      surfaceHelp: "Click the four corners in order, then drag each blue handle independently to refine the surface.",
      resetSurface: "Reset corners",
      readyToAnalyze: "Ready to analyze the In/Out range.",
      loading: "loading…",
      unavailable: "unavailable",
      analyze: "Analyze",
      analyzing: "Analyzing…",
      cancelAnalysis: "Cancel analysis",
      cancellingAnalysis: "Cancelling analysis…",
      play: "Play",
      pause: "Pause",
      reverseTracking: "Reverse tracking",
      preparingPreview: "Preparing preview {count} / {total}…",
      skippingPreview: "Skipping preview…",
      trackingPreview: "Tracking preview · frame {current} / {total} · confidence {confidence}%",
      trackingPreviewAlt: "Tracking preview",
      previewNavigation: "Browse the analyzed frames",
      correctionHelp: "Click the image to correct the point, then re-track from this frame.",
      surfaceCorrectionHelp: "Drag a surface corner to correct this frame, then re-track before or after it.",
      retrackFromHere: "Re-track from this frame",
      retrackBefore: "Re-track before this frame",
      retrackAfter: "Re-track after this frame",
      retracking: "Re-tracking from the corrected frame…",
      confidenceThreshold: "Confidence alert threshold: {value}%",
      searchArea: "Search area: ±{value} px",
      surfaceDetail: "Surface tracking points: {value}",
      surfaceDetailHelp: "More points can improve recovery on detailed surfaces, but take longer to analyze.",
      frameRateWarning: "The source is {mediaFps} fps and the sequence is {sequenceFps} fps. This mismatch can cause jitter in the applied tracking.",
      uncertainFrames: "{count} uncertain image(s)",
      nextUncertain: "Next uncertain",
      uncertainMarker: "Uncertain image {current}",
      inImageAlt: "Sequence image at the In point",
      emptyPreview: "The sequence image at the In point will appear here after preparation.",
      sourceTitle: "1. Tracking source",
      previewTitle: "2. Preview",
      skipPreview: "Skip preview",
      skipPreviewBefore: "Skip preview generation",
      previewSkippedBefore: "Preview generation skipped",
      longPreviewWarning: "This range contains {count} preview images. Generating them can take time and use temporary storage.",
      generatePreview: "Generate preview images",
      start: "Start",
      previousFrame: "− frame",
      nextFrame: "+ frame",
      applyTitle: "3. Apply",
      applyHelp: "After tracking, select one or more destination clips. One Position keyframe will be created for every valid frame.",
      applySurfaceHelp: "After surface tracking, select one or more destination clips. Corner Pin will receive four keys for every sequence frame.",
      surfaceMotion: "Preserve shape",
      surfacePerspective: "Match perspective",
      applySurfaceMotionHelp: "Use the surface as a movement reference. Transform will apply Position, Rotation and uniform Scale without warping the target.",
      applySurfacePerspectiveHelp: "Fit the target to all four tracked corners with Corner Pin. This can warp the target to match perspective.",
      applySurfaceMotion: "Apply preserved motion",
      applySurfacePerspective: "Apply perspective",
      applyTrajectory: "Apply trajectory",
      selectDestination: "Select at least one destination clip, different from the source clip, in the same sequence.",
      diagnostics: "Diagnostics",
      copy: "Copy",
      nativeEngine: "Native engine",
      updateAvailable: "Version {version} is available. Download for {platform}",
      languageButton: "EN"
    },
    fr: {
      releaseTitle: "Nouveautés",
      releaseClose: "Fermer",
      releaseEmpty: "Aucun message disponible pour cette version.",
      noClip: "Aucun clip source",
      noMedia: "Métadonnées vidéo non lues",
      sourceClip: "Clip à analyser",
      capturePrepare: "Préparer le suivi",
      stopPreparation: "Arrêter la préparation",
      stoppingPreparation: "Arrêt de la préparation…",
      chooseSourceFile: "Choisir le fichier source…",
      sourceUsesProxy: "Premiere ne fournit pas le chemin original ; le proxy associé sera analysé.",
      sourcePathUnavailable: "Premiere ne fournit pas de chemin média exploitable. Choisissez le fichier source original pour continuer.",
      video: "Vidéo",
      selectCapture: "Sélectionnez puis capturez le clip à analyser.",
      preparingSource: "Préparation de l’aperçu source… {percent}%",
      analysisRunning: "Analyse en cours… {percent}%",
      liveProgress: "Analyse de {count} images…",
      analysisReady: "{count} images analysées · {uncertain} incertaines. Vérifiez-les avant l’application.",
      inImageLoaded: "Image du point In chargée. Cliquez dans l’image pour placer le point de tracking.",
      directVideoLoaded: "Vidéo source originale prête. Cliquez dans la vidéo pour placer le point de tracking.",
      sourceReady: "Sélection validée. Le moteur OpenCV constitue le prochain jalon.",
      trackingMode: "Mode de tracking",
      pointMode: "1 point",
      surfaceMode: "Surface",
      twoPointMode: "2 points",
      maskMode: "Masque",
      maskQuickStart: "Suivre le masque sélectionné",
      maskHelp: "Suivez un masque d’opacité dans Premiere, puis masquez les autres pistes vidéo avant l’analyse.",
      twoPointHelp: "Sélectionnez deux points distincts, puis ajustez-les en déplaçant les poignées.",
      twoPointReview: "Vérifiez les deux points. Réinitialisez la sélection pour choisir de nouveaux points.",
      twoPointApplyHelp: "Applique Position et les options Rotation et Échelle à Transform.",
      twoPointRotation: "Rotation",
      twoPointScale: "Échelle",
      surfaceHelp: "Cliquez les quatre coins dans l’ordre, puis déplacez chaque poignée bleue indépendamment pour ajuster la surface.",
      resetSurface: "Réinitialiser les coins",
      readyToAnalyze: "Prêt à analyser la plage In/Out.",
      loading: "chargement…",
      unavailable: "indisponible",
      analyze: "Analyser",
      analyzing: "Analyse en cours…",
      cancelAnalysis: "Annuler l’analyse",
      cancellingAnalysis: "Annulation de l’analyse…",
      play: "Lire",
      pause: "Pause",
      reverseTracking: "Reverse tracking",
      preparingPreview: "Préparation de l’aperçu {count} / {total}…",
      skippingPreview: "Aperçu ignoré…",
      trackingPreview: "Aperçu tracking · image {current} / {total} · confiance {confidence}%",
      trackingPreviewAlt: "Aperçu du tracking",
      previewNavigation: "Parcourir les images analysées",
      correctionHelp: "Cliquez dans l’image pour corriger le point, puis relancer le tracking depuis cette image.",
      surfaceCorrectionHelp: "Déplacez un coin pour corriger cette image, puis relancez le tracking avant ou après celle-ci.",
      retrackFromHere: "Relancer depuis cette image",
      retrackBefore: "Relancer avant cette image",
      retrackAfter: "Relancer après cette image",
      retracking: "Reprise du tracking depuis l’image corrigée…",
      confidenceThreshold: "Seuil d’alerte confiance : {value}%",
      searchArea: "Zone de recherche : ±{value} px",
      surfaceDetail: "Points analysés sur la surface : {value}",
      surfaceDetailHelp: "Davantage de points peuvent mieux récupérer une surface détaillée, mais rallongent l’analyse.",
      frameRateWarning: "La source est à {mediaFps} i/s et la séquence à {sequenceFps} i/s. Cette différence peut provoquer un tremblement du tracking appliqué.",
      uncertainFrames: "{count} image(s) incertaine(s)",
      nextUncertain: "Suivante incertaine",
      uncertainMarker: "Image incertaine {current}",
      inImageAlt: "Image de la séquence au point In",
      emptyPreview: "L’image de la séquence au point In apparaîtra ici après préparation.",
      sourceTitle: "1. Source du tracking",
      previewTitle: "2. Prévisualisation",
      skipPreview: "Ignorer l’aperçu",
      skipPreviewBefore: "Ne pas générer l’aperçu",
      previewSkippedBefore: "Génération d’aperçu ignorée",
      longPreviewWarning: "Cette plage contient {count} images d’aperçu. Leur génération peut prendre du temps et utiliser du stockage temporaire.",
      generatePreview: "Générer les images d’aperçu",
      start: "Début",
      previousFrame: "− image",
      nextFrame: "+ image",
      applyTitle: "3. Application",
      applyHelp: "Après le tracking, sélectionnez un ou plusieurs clips de destination. Une clé Position sera créée pour chaque image valide.",
      applySurfaceHelp: "Après le suivi de surface, sélectionnez un ou plusieurs clips de destination. Corner Pin recevra quatre clés pour chaque image de la séquence.",
      surfaceMotion: "Conserver la forme",
      surfacePerspective: "Suivre la perspective",
      applySurfaceMotionHelp: "Utilise la surface comme référence de mouvement. Transform applique Position, Rotation et Échelle uniforme sans déformer le média cible.",
      applySurfacePerspectiveHelp: "Ajuste le média cible aux quatre coins avec Corner Pin. Cela peut le déformer pour suivre la perspective.",
      applySurfaceMotion: "Appliquer le mouvement conservé",
      applySurfacePerspective: "Appliquer la perspective",
      applyTrajectory: "Appliquer la trajectoire",
      selectDestination: "Sélectionnez au moins un clip de destination différent du clip source dans la même séquence.",
      diagnostics: "Diagnostic",
      copy: "Copier",
      nativeEngine: "Moteur natif",
      updateAvailable: "La version {version} est disponible. Télécharger pour {platform}",
      languageButton: "FR"
    }
  };

  // Format a translated panel string and leave missing placeholders visible during development.
  function t(key, values) {
    const template = translations[state.language][key] || translations.en[key] || key;
    return template.replace(/\{(\w+)\}/g, (match, name) => {
      return values && values[name] !== undefined ? String(values[name]) : match;
    });
  }

  // Escape dynamic Premiere labels before inserting them into the panel markup.
  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // Add timestamped diagnostics while retaining a generous support-report history.
  function addLog(message) {
    // Preserve the original host error: Premiere's UI locale can differ from the panel language.
    const now = new Date();
    const timestamp = [now.getHours(), now.getMinutes(), now.getSeconds()].map((value) => String(value).padStart(2, "0")).join(":") + "." + String(now.getMilliseconds()).padStart(3, "0");
    state.log.push("[" + timestamp + "] " + String(message));
    state.log = state.log.slice(-500);
  }

  // Treat an original-file video and a Premiere-exported still as equivalent initial preview surfaces.
  function hasInitialPreview() {
    return Boolean(state.trackingPreview && state.trackingPreview.frames.length) || Boolean(state.previewVideo && !state.videoUnavailable) || Boolean(state.preview);
  }

  // Decode a panel-sized PNG from the original media so Premiere never has to export preview frames.
  async function renderNativePreviewFrame(seconds) {
    if (!state.source || !state.source.mediaPath) {
      throw new Error("A local source media path is required for the native preview.");
    }
    const startedAt = Date.now();
    const storage = require("uxp").storage.localFileSystem;
    if (!state.nativePreview) {
      state.nativePreview = { folder: await storage.getTemporaryFolder(), serial: 0 };
    }
    const fileName = "pmt-native-preview-" + Date.now() + "-" + state.nativePreview.serial++ + ".png";
    const file = await state.nativePreview.folder.createFile(fileName, { overwrite: true });
    const decoded = await root.PMT_NATIVE.renderPreviewFrame(state.source.mediaPath, Number(seconds), file.nativePath, 960);
    const elapsed = Date.now() - startedAt;
    addLog("Native source frame: " + Number(decoded.frame) + " at " + Number(decoded.seconds).toFixed(3) + " s · " + Number(decoded.width) + " × " + Number(decoded.height) + " · " + elapsed + " ms.");
    return { url: file.url, fileName, width: Number(decoded.width), height: Number(decoded.height), seconds: Number(decoded.seconds) };
  }

  // Pre-create UXP file entries so native sequential tracking can fill them without per-frame seek or panel work.
  async function prepareNativePreviewCache(startSeconds, endSeconds) {
    if (!state.media || !Number(state.media.framesPerSecond)) return "";
    if (!state.nativePreview) {
      // Give every captured source an isolated folder so a persistent UXP panel cannot reuse PNGs from another project.
      const storage = require("uxp").storage.localFileSystem;
      const temporaryFolder = await storage.getTemporaryFolder();
      const cacheFolder = await temporaryFolder.createFolder("pmt-native-cache-" + Date.now());
      state.nativePreview = { folder: cacheFolder, serial: 0 };
    }
    const framesPerSecond = Number(state.media.framesPerSecond);
    const firstFrame = Math.max(0, Math.floor(Number(startSeconds) * framesPerSecond));
    const lastFrame = Math.ceil(Number(endSeconds) * framesPerSecond);
    state.nativePreview.cache = {};
    for (let frame = firstFrame; frame <= lastFrame; frame += 1) {
      const fileName = "pmt-native-track-" + frame + ".png";
      state.nativePreview.cache[fileName] = await state.nativePreview.folder.createFile(fileName, { overwrite: true });
    }
    addLog("Native preview cache reserved: " + (lastFrame - firstFrame + 1) + " frames.");
    return state.nativePreview.folder.nativePath;
  }

  // Discard progress data that belongs to an earlier source, range, or tracking point.
  function clearTrackingPreview() {
    if (previewPlaybackTimer) {
      clearTimeout(previewPlaybackTimer);
      previewPlaybackTimer = null;
    }
    if (previewScrubTimer) {
      // Cancel a queued slider repaint when its preview is no longer valid.
      clearTimeout(previewScrubTimer);
      previewScrubTimer = null;
    }
    state.trackingPreview = null;
    state.previewFrameIndex = 0;
    state.previewActiveBuffer = "a";
    state.previewPaintRequest += 1;
    state.previewPlaying = false;
    state.previewBuildCount = 0;
    state.previewBuildTotal = 0;
    state.previewSkipRequested = false;
    state.previewGenerationDeferred = false;
    state.previewGenerationConfirmed = false;
    state.correction = null;
    state.liveSamples = [];
    state.analysisTaskId = "";
    state.analysisSampleIndex = 0;
    // Keep a stop request made during asynchronous source capture until preparation can observe it.
    if (state.operation !== "preparation") {
      state.cancelRequested = false;
    }
  }

  // Keep the established point workflow separate from the four-corner planar workflow.
  function isSurfaceMode() {
    return state.trackingMode === "surface";
  }

  // Two-point mode reuses the numbered handles used by the surface preview.
  function isTwoPointMode() { return state.trackingMode === "two-point"; }
  // Mask tracking uses rendered sequence frames and needs no manually selected tracking point.
  function isMaskMode() { return state.trackingMode === "mask"; }

  function hasMultiplePoints() { return isSurfaceMode() || isTwoPointMode(); }

  // Enable analysis only after all reference points have been selected.
  function hasTrackingReference() {
    return isTwoPointMode() ? state.referenceCorners.length === 2 : isSurfaceMode() ? state.referenceCorners.length === 4 : Boolean(state.referencePoint);
  }

  // Format one captured clip for compact display in a docked panel.
  function clipLabel(clip, emptyLabel) {
    if (!clip) {
      return emptyLabel;
    }
    return clip.name + " · V" + (clip.trackIndex + 1);
  }

  // Format native decoder metadata without exposing implementation-only fields in the panel.
  function mediaLabel(media) {
    if (!media) {
      return t("noMedia");
    }
    const frameRate = Number(media.framesPerSecond || 0);
    const frameCount = Number(media.frameCount || 0);
    const size = Number(media.width || 0) + " × " + Number(media.height || 0);
    const frameRateLabel = frameRate > 0 ? frameRate.toFixed(3).replace(/\.0+$/, "") + " fps" : "unknown frame rate";
    const frameCountLabel = frameCount > 0 ? frameCount + " frames" : "unknown frame count";
    return size + " · " + frameRateLabel + " · " + frameCountLabel + " · " + String(media.backend || "unknown backend");
  }

  // Premiere's sequence timebase is expressed in ticks per frame; use it only when the host returned a valid value.
  function getSequenceFrameRate() {
    const timebase = Number(state.range && state.range.timebase);
    const ticksPerSecond = 254016000000;
    const framesPerSecond = ticksPerSecond / timebase;
    return Number.isFinite(framesPerSecond) && framesPerSecond > 0 ? framesPerSecond : 0;
  }

  // Treat integer frame-rate multiples in either direction as safe for the frame-aligned keyframe workflow.
  function frameRatesAreCompatible(mediaFramesPerSecond, sequenceFramesPerSecond) {
    const mediaRate = Number(mediaFramesPerSecond);
    const sequenceRate = Number(sequenceFramesPerSecond);
    if (!Number.isFinite(mediaRate) || mediaRate <= 0 || !Number.isFinite(sequenceRate) || sequenceRate <= 0) {
      return true;
    }
    const ratio = mediaRate / sequenceRate;
    const inverseRatio = sequenceRate / mediaRate;
    return Math.abs(ratio - Math.round(ratio)) < 0.02 || Math.abs(inverseRatio - Math.round(inverseRatio)) < 0.02;
  }

  // Warn before analysis when frames cannot be paired cleanly between the source media and the active sequence.
  function getFrameRateWarning() {
    const mediaRate = Number(state.media && state.media.framesPerSecond);
    const sequenceRate = getSequenceFrameRate();
    if (frameRatesAreCompatible(mediaRate, sequenceRate)) {
      return "";
    }
    return t("frameRateWarning", {
      mediaFps: mediaRate.toFixed(3).replace(/\.0+$/, ""),
      sequenceFps: sequenceRate.toFixed(3).replace(/\.0+$/, "")
    });
  }

  // Magnify the small source-pixel search radius so its change remains visible in a compact 4K preview.
  function getSearchAreaVisualSize() {
    return Math.round(18 + Number(state.searchRadius) * 1.5);
  }

  // Resize every visible search window during a slider drag without rebuilding the active Spectrum control.
  function updateSearchAreaSize(rootNode) {
    if (!rootNode) {
      return;
    }
    const visualSize = getSearchAreaVisualSize();
    Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-search-area"), (searchArea) => {
      searchArea.style.width = String(visualSize) + "px";
      searchArea.style.height = String(visualSize) + "px";
    });
  }

  // Prefer the sequence In/Out intersection, then fall back to the selected clip when the markers belong elsewhere.
  function getSourceTimelineRange() {
    if (!state.source || !state.range) {
      return null;
    }
    const clipStart = Number(state.source.start.seconds);
    const clipEnd = Number(state.source.end.seconds);
    if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) {
      return null;
    }
    const sequenceStart = Math.max(Number(state.range.inPoint.seconds), Number(state.source.start.seconds));
    const sequenceEnd = Math.min(Number(state.range.outPoint.seconds), Number(state.source.end.seconds));
    if (Number.isFinite(sequenceStart) && Number.isFinite(sequenceEnd) && sequenceEnd > sequenceStart) {
      return { sequenceStart, sequenceEnd, usesClipRange: false };
    }
    return { sequenceStart: clipStart, sequenceEnd: clipEnd, usesClipRange: true };
  }

  // Intersect the visible sequence range with the source clip and convert it into source-media seconds.
  function getTrackingMediaRange() {
    if (!state.source || !state.range || !hasTrackingReference()) {
      throw new Error("Capture and prepare a source, then place the tracking reference.");
    }
    if (state.source.reversed) {
      throw new Error("Reversed clip tracking is not supported yet.");
    }
    const speed = Number(state.source.speed);
    const normalizedSpeed = speed === 100 ? 1 : speed;
    if (!Number.isFinite(normalizedSpeed) || normalizedSpeed <= 0) {
      throw new Error("The source clip speed is invalid.");
    }
    const timelineRange = getSourceTimelineRange();
    if (!timelineRange) {
      throw new Error("The selected source clip has no usable timeline range.");
    }
    return {
      startSeconds: Number(state.source.inPoint.seconds) + (timelineRange.sequenceStart - Number(state.source.start.seconds)) * normalizedSpeed,
      endSeconds: Number(state.source.inPoint.seconds) + (timelineRange.sequenceEnd - Number(state.source.start.seconds)) * normalizedSpeed,
      usesClipRange: timelineRange.usesClipRange
    };
  }

  // Convert the visible sequence window to the original-file clock before a reference point has been chosen.
  function getPreviewVideoRange() {
    if (!state.source || !state.range) {
      return null;
    }
    const speed = Number(state.source.speed) === 100 ? 1 : Number(state.source.speed);
    const timelineRange = getSourceTimelineRange();
    if (state.source.reversed || !Number.isFinite(speed) || speed <= 0 || !timelineRange) {
      return null;
    }
    return {
      startSeconds: Number(state.source.inPoint.seconds) + (timelineRange.sequenceStart - Number(state.source.start.seconds)) * speed,
      endSeconds: Number(state.source.inPoint.seconds) + (timelineRange.sequenceEnd - Number(state.source.start.seconds)) * speed,
      usesClipRange: timelineRange.usesClipRange
    };
  }

  // Select the latest known sample at the video playhead without forcing UXP to repaint the video image itself.
  function getSampleAtVideoTime(seconds) {
    const samples = state.tracking || state.liveSamples;
    if (!samples || !samples.length || !Number.isFinite(Number(seconds))) {
      return null;
    }
    let selected = samples[0];
    for (let index = 1; index < samples.length; index += 1) {
      if (Number(samples[index].seconds) > Number(seconds)) {
        break;
      }
      selected = samples[index];
    }
    return selected;
  }

  // Format one native confidence score for both the current frame label and the review markers.
  function confidencePercent(sample) {
    return Math.round(Math.max(0, Math.min(1, Number(sample && sample.confidence) || 0)) * 100);
  }

  // Keep only preview images that need attention at the current user-selected confidence threshold.
  function getPreviewUncertainIndexes() {
    const frames = state.trackingPreview && state.trackingPreview.frames ? state.trackingPreview.frames : [];
    return frames.reduce((indexes, frame, index) => {
      if (!frame.valid || Number(frame.confidence) < Number(state.confidenceThreshold)) {
        indexes.push(index);
      }
      return indexes;
    }, []);
  }

  // Bound visible marker count while preserving the first and last doubtful areas on long analyses.
  function selectUncertainMarkerIndexes(indexes) {
    const limit = 40;
    if (indexes.length <= limit) {
      return indexes;
    }
    return Array.from({ length: limit }, (_, index) => indexes[Math.round(index * (indexes.length - 1) / (limit - 1))]);
  }

  // Draw a scaled visual representation of the configured optical-flow search window at its normalized location.
  function searchAreaMarkup(point) {
    if (!point) {
      return "";
    }
    const visualSize = getSearchAreaVisualSize();
    return '<div class="pmt-search-area" style="left:' + (Number(point.x) * 100).toFixed(3) + '%;top:' + (Number(point.y) * 100).toFixed(3) + '%;width:' + String(visualSize) + 'px;height:' + String(visualSize) + 'px"></div>';
  }

  // Convert normalized corners into the stable 0–100 viewBox coordinates used by the non-interactive shape overlay.
  function surfacePolygonPoints(corners) {
    return (Array.isArray(corners) ? corners : []).map((corner) => {
      return (Number(corner.x) * 100).toFixed(3) + "," + (Number(corner.y) * 100).toFixed(3);
    }).join(" ");
  }

  // Prefer the user-edited quadrilateral while reviewing its source frame, otherwise show the native tracking result.
  function surfaceCornersForPreview(frame) {
    const correction = state.correction;
    if (correction && Array.isArray(correction.corners) && correction.frameIndex === state.previewFrameIndex) {
      return correction.corners;
    }
    return frame && Array.isArray(frame.corners) ? frame.corners : state.referenceCorners;
  }

  // Keep draggable handles as HTML controls while SVG draws only the lightweight surface fill and dotted outline.
  function surfaceCornersMarkup(corners, editable) {
    if (!Array.isArray(corners) || !corners.length) {
      return "";
    }
    const points = surfacePolygonPoints(corners);
    const shape = corners.length >= 3
      ? '<svg class="pmt-surface-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon id="pmt-surface-polygon" points="' + points + '"></polygon></svg>'
      : '<svg class="pmt-surface-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline id="pmt-surface-polygon" points="' + points + '"></polyline></svg>';
    const handles = corners.map((corner, index) => {
      const className = editable ? "pmt-surface-corner pmt-surface-corner-editable" : "pmt-surface-corner";
      const attributes = editable
        ? ' role="button" tabindex="0" aria-label="Surface corner ' + String(index + 1) + '"'
        : ' aria-hidden="true"';
      return '<div class="' + className + '" data-surface-corner="' + String(index) + '"' + attributes + ' style="left:' + (Number(corner.x) * 100).toFixed(3) + '%;top:' + (Number(corner.y) * 100).toFixed(3) + '%">' + String(index + 1) + '</div>';
    }).join("");
    return shape + handles;
  }

  // Render attention markers below the host-provided slider without replacing its validated transport control.
  function uncertainMarkersMarkup(indexes, frameCount) {
    if (!indexes.length || frameCount < 2) {
      return '<div class="pmt-label">' + escapeHtml(t("uncertainFrames", { count: 0 })) + '</div>';
    }
    const markers = selectUncertainMarkerIndexes(indexes).map((index) => {
      const left = index / (frameCount - 1) * 100;
      return '<div class="pmt-uncertain-marker" role="button" tabindex="0" data-preview-index="' + String(index) + '" style="left:' + left.toFixed(3) + '%" aria-label="' + escapeHtml(t("uncertainMarker", { current: index + 1 })) + '"></div>';
    }).join("");
    return '<div class="pmt-uncertain-summary">' + escapeHtml(t("uncertainFrames", { count: indexes.length })) + '</div><div class="pmt-uncertain-markers" aria-label="' + escapeHtml(t("uncertainFrames", { count: indexes.length })) + '">' + markers + '</div>';
  }

  // Render a skin-free accessible control because Premiere adds an inner box to native buttons.
  function buttonMarkup(id, label, classNames, disabled, selected) {
    const classes = ["pmt-button"].concat(classNames || []).join(" ");
    const pressed = typeof selected === "boolean" ? ' aria-pressed="' + String(selected) + '"' : "";
    return '<div class="' + classes + '" id="' + id + '" role="button"' + pressed + ' aria-disabled="' + String(Boolean(disabled)) + '" data-disabled="' + String(Boolean(disabled)) + '" tabindex="' + (disabled ? "-1" : "0") + '">' + escapeHtml(label) + '</div>';
  }

  // Compare numeric release tags while treating a missing version segment as zero.
  function compareVersions(left, right) {
    const leftParts = String(left || "").replace(/^v/i, "").split(".").map(Number);
    const rightParts = String(right || "").replace(/^v/i, "").split(".").map(Number);
    const length = Math.max(leftParts.length, rightParts.length);
    for (let index = 0; index < length; index += 1) {
      const leftNumber = Number.isFinite(leftParts[index]) ? leftParts[index] : 0;
      const rightNumber = Number.isFinite(rightParts[index]) ? rightParts[index] : 0;
      if (leftNumber > rightNumber) return 1;
      if (leftNumber < rightNumber) return -1;
    }
    return 0;
  }

  // Map the host platform to the matching release filename token, never falling back to another operating system.
  function getUpdatePlatform() {
    const navigatorValue = root.navigator || {};
    const platform = String(navigatorValue.userAgent || "") + " " + String(navigatorValue.platform || "");
    if (/windows|win32|win64/i.test(platform)) {
      return { assetToken: "windows-x64", label: "Windows x64" };
    }
    return { assetToken: "macos-arm64", label: "macOS" };
  }

  // Pick only the signed installer built for this panel's platform from one GitHub release.
  function findPlatformReleaseAsset(assets, platform) {
    return (Array.isArray(assets) ? assets : []).find((asset) => {
      const name = String(asset && asset.name || "").toLowerCase().replace(/_/g, "-");
      return /\.ccx$/i.test(name) && name.indexOf(platform.assetToken) !== -1 && Boolean(asset.browser_download_url);
    }) || null;
  }

  // Start a single background release check after the panel has rendered for the first time.
  function startUpdateCheck(rootNode) {
    if (updateCheckStarted) return;
    updateCheckStarted = true;
    checkForUpdates(rootNode);
  }

  // Query the official GitHub release feed and expose a banner only for a newer compatible installer.
  async function checkForUpdates(rootNode) {
    if (typeof fetch !== "function") {
      updateState = { available: false, checking: false, latestVersion: "", downloadUrl: "", platformLabel: "", error: "Fetch unavailable" };
      addLog("Update check skipped: fetch is unavailable.");
      return;
    }
    updateState = Object.assign({}, updateState, { checking: true, error: "" });
    try {
      const response = await fetch("https://api.github.com/repos/" + githubRepo + "/releases/latest", {
        headers: { Accept: "application/vnd.github+json" }
      });
      if (!response || !response.ok) throw new Error("GitHub latest release returned " + (response ? response.status : "no response"));
      const release = await response.json();
      const latestVersion = String(release.tag_name || "").replace(/^v/i, "");
      const currentVersion = String(root.PMT_VERSION || "0.0.0");
      const platform = getUpdatePlatform();
      const asset = findPlatformReleaseAsset(release.assets, platform);
      if (latestVersion && asset && compareVersions(latestVersion, currentVersion) > 0) {
        updateState = { available: true, checking: false, latestVersion, downloadUrl: asset.browser_download_url, platformLabel: platform.label, error: "" };
        addLog("Update available: " + latestVersion + " · " + platform.label + ".");
        render(rootNode);
        return;
      }
      updateState = { available: false, checking: false, latestVersion, downloadUrl: "", platformLabel: platform.label, error: "" };
      if (latestVersion && !asset) addLog("Update check found no " + platform.label + " .ccx asset in release " + latestVersion + ".");
    } catch (error) {
      updateState = { available: false, checking: false, latestVersion: "", downloadUrl: "", platformLabel: "", error: error && error.message ? error.message : String(error) };
      addLog("Update check failed: " + updateState.error);
    }
  }

  // Open an approved external URL through UXP and copy it when the host blocks browser launching.
  async function openExternalUrl(rootNode, url, reason) {
    const normalizedUrl = String(url || "").trim();
    if (!normalizedUrl) return;
    try {
      const uxp = typeof require === "function" ? require("uxp") : null;
      if (!uxp || !uxp.shell || typeof uxp.shell.openExternal !== "function") {
        throw new Error("UXP shell.openExternal is unavailable.");
      }
      const result = await uxp.shell.openExternal(normalizedUrl, reason || "Open a Motion Tracker link.");
      if (result) {
        throw new Error(String(result));
      }
      addLog("External link opened in the default browser.");
    } catch (error) {
      // Retain a useful way to reach the page if this Premiere host denies external processes.
      try {
        await writeClipboardText(normalizedUrl);
        addLog("Could not open the external link; its URL was copied to the clipboard. " + (error && error.message ? error.message : String(error)));
      } catch (clipboardError) {
        addLog("Could not open or copy the external link. " + (clipboardError && clipboardError.message ? clipboardError.message : String(clipboardError)));
      }
    }
    render(rootNode);
  }

  // Keep the version badge focused on the public product page rather than the release feed.
  async function openProductPage(rootNode) {
    addLog("Opening Motion Tracker product page: " + productPageUrl + ".");
    await openExternalUrl(rootNode, productPageUrl, "Open the Motion Tracker product page.");
  }

  // Open the exact matching GitHub asset selected by the background update check.
  async function downloadUpdate(rootNode) {
    addLog("Opening Motion Tracker update download: " + updateState.downloadUrl + ".");
    await openExternalUrl(rootNode, updateState.downloadUrl, "Download the Motion Tracker update.");
  }

  // Render an accessible skin-free checkbox because native UXP control styling varies by host version.
  function checkboxMarkup(id, label, checked, disabled) {
    return '<div class="pmt-checkbox" id="' + id + '" role="checkbox" aria-checked="' + String(Boolean(checked)) + '" aria-disabled="' + String(Boolean(disabled)) + '" data-disabled="' + String(Boolean(disabled)) + '" tabindex="' + (disabled ? "-1" : "0") + '"><span class="pmt-checkbox-box" aria-hidden="true">' + (checked ? "✓" : "") + '</span><span>' + escapeHtml(label) + '</span></div>';
  }

  // Compute the main readiness message from Premiere and native addon state.
  function getBanner() {
    const nativeStatus = root.PMT_NATIVE.probe();
    if (state.operation === "preparation") {
      const percent = state.preparationTotalFrames > 0 ? Math.min(99, Math.floor(state.liveSamples.length / state.preparationTotalFrames * 100)) : 0;
      return { tone: "warning", text: state.cancelRequested ? t("stoppingPreparation") : t("preparingSource", { percent }) };
    }
    if (state.operation === "analysis") {
      // Estimate progress from the durable samples already published by the native worker.
      const percent = state.analysisTotalFrames > 0 ? Math.min(99, Math.floor(state.liveSamples.length / state.analysisTotalFrames * 100)) : 0;
      return { tone: "warning", text: state.cancelRequested ? t("cancellingAnalysis") : t("analysisRunning", { percent }) };
    }
    if (state.operation === "preview") {
      return { tone: "warning", text: state.previewSkipRequested ? t("skippingPreview") : t("preparingPreview", { count: state.previewBuildCount, total: state.previewBuildTotal }) };
    }
    if (!state.source) {
      return { tone: "warning", text: t("selectCapture") };
    }
    if (isMaskMode()) {
      if (state.tracking) {
        const uncertain = root.PMT_TRAJECTORY.findUncertainSamples(state.tracking, state.confidenceThreshold).length;
        return { tone: "success", text: t("analysisReady", { count: state.tracking.length, uncertain }) };
      }
      return { tone: "success", text: t("maskHelp") };
    }
    if (hasInitialPreview()) {
      if (state.tracking) {
        const uncertain = root.PMT_TRAJECTORY.findUncertainSamples(state.tracking, state.confidenceThreshold).length;
        return { tone: "success", text: t("analysisReady", { count: state.tracking.length, uncertain }) };
      }
      return { tone: "success", text: state.previewVideo && !state.videoUnavailable ? t("directVideoLoaded") : t("inImageLoaded") };
    }
    if (!nativeStatus.available) {
      return { tone: "warning", text: t("sourceReady") };
    }
    return { tone: "success", text: t("readyToAnalyze") };
  }

  // Expose native work immediately so waiting for a source cache never looks like an unresponsive panel.
  function getOperationProgress() {
    if (state.operation === "preparation") {
      const total = Number(state.preparationTotalFrames);
      const percent = total > 0 ? Math.min(99, Math.floor(state.liveSamples.length / total * 100)) : 0;
      return { active: true, percent, indeterminate: total <= 0 };
    }
    if (state.operation === "analysis") {
      const total = Number(state.analysisTotalFrames);
      const percent = total > 0 ? Math.min(99, Math.floor(state.liveSamples.length / total * 100)) : 0;
      return { active: true, percent, indeterminate: total <= 0 };
    }
    return { active: false, percent: 0, indeterminate: false };
  }

  // Show only the message explicitly written for this installed version.
  function shouldShowReleaseMessage() {
    const message = root.PMT_RELEASE_MESSAGE;
    if (!message || message.version !== root.PMT_VERSION || !(message.en || message.fr)) return false;
    try {
      return root.localStorage.getItem("pmt-dismissed-release") !== message.version;
    } catch (error) {
      return true;
    }
  }

  // Reopen the current announcement from the version button without changing its saved dismissal.
  function openReleaseMessage(rootNode) {
    releaseMessageVisible = true;
    render(rootNode);
  }

  // Avoid showing outdated notes when a release has no matching message.
  function releaseMessageText() {
    const message = root.PMT_RELEASE_MESSAGE;
    if (!message || message.version !== root.PMT_VERSION) return t("releaseEmpty");
    return message[state.language] || message.en || message.fr || t("releaseEmpty");
  }

  // Remember dismissal across Premiere sessions; a storage failure still allows closing the dialog.
  function closeReleaseMessage(rootNode) {
    releaseMessageVisible = false;
    try {
      root.localStorage.setItem("pmt-dismissed-release", root.PMT_VERSION);
    } catch (error) {
      addLog("Could not save release message dismissal.");
    }
    render(rootNode);
  }

  // Render the complete prototype panel after each state change.
  function render(rootNode) {
    const banner = getBanner();
    const nativeStatus = root.PMT_NATIVE.probe();
    const nativeLabel = nativeStatus.available
      ? nativeStatus.version + " · self-test " + nativeStatus.selfTest
      : (nativeStatus.loading ? t("loading") : t("unavailable"));
    const canPrepare = Boolean(state.source && !state.busy);
    const surfaceMode = isSurfaceMode();
    const twoPointMode = isTwoPointMode();
    const multiPointMode = hasMultiplePoints();
    const canAnalyze = Boolean(canPrepare && state.media && state.range && hasInitialPreview() && (isMaskMode() || hasTrackingReference()));
    const canApplyTracking = Boolean(canPrepare && state.tracking && state.tracking.length >= 2 && state.range && state.range.sequenceId === state.source.sequenceId);
    const canPlayPreview = Boolean(!state.busy && ((state.previewVideo && !state.videoUnavailable) || (state.trackingPreview && state.trackingPreview.frames.length > 1)));
    const analyzeLabel = state.operation === "analysis" ? t("analyzing") : t("analyze");
    const playbackFrame = state.trackingPreview && state.trackingPreview.frames[state.previewFrameIndex];
    const hasCorrection = Boolean(state.tracking && state.correction && playbackFrame && state.correction.frameIndex === state.previewFrameIndex);
    // Before analysis, show the point selected on the current cache frame instead of the cache placeholder coordinates.
    const displayedPoint = hasCorrection ? state.correction.point : (!state.tracking && state.referencePoint ? state.referencePoint : playbackFrame);
    const canRetrack = Boolean(!state.busy && hasCorrection && state.tracking && state.tracking.length > 1 && Number(playbackFrame.seconds) < Number(state.tracking[state.tracking.length - 1].seconds));
    const uncertainIndexes = getPreviewUncertainIndexes();
    const currentConfidence = confidencePercent(playbackFrame);
    const previewSurfaceCorners = multiPointMode ? (state.tracking ? surfaceCornersForPreview(playbackFrame) : state.referenceCorners) : (state.tracking && playbackFrame ? playbackFrame.corners : state.referenceCorners);
    const previewContent = playbackFrame
      ? '<div class="pmt-preview-stage"><img class="pmt-preview-buffer pmt-preview-buffer-active" id="pmt-tracking-image-a" src="' + escapeHtml(playbackFrame.url) + '" alt="' + escapeHtml(t("trackingPreviewAlt")) + '"><img class="pmt-preview-buffer" id="pmt-tracking-image-b" alt=""></div>' + (multiPointMode ? (Array.isArray(previewSurfaceCorners) ? previewSurfaceCorners.map(searchAreaMarkup).join("") : "") + surfaceCornersMarkup(previewSurfaceCorners, !twoPointMode || !state.tracking) : searchAreaMarkup(displayedPoint) + '<div class="pmt-tracking-point" id="pmt-preview-point" style="left:' + (Number(displayedPoint.x) * 100).toFixed(3) + '%;top:' + (Number(displayedPoint.y) * 100).toFixed(3) + '%"></div>') + '<div class="pmt-preview-status" id="pmt-preview-status">' + escapeHtml(t("trackingPreview", { current: state.previewFrameIndex + 1, total: state.trackingPreview.frames.length, confidence: currentConfidence })) + '</div>'
      : state.previewVideo && !state.videoUnavailable
      ? '<video class="pmt-preview-video" id="pmt-preview-video" src="' + escapeHtml(state.previewVideo.url) + '" muted playsinline preload="metadata"></video>' + (multiPointMode
        ? state.referenceCorners.map(searchAreaMarkup).join("") + surfaceCornersMarkup(state.referenceCorners, true)
        : state.referencePoint ? searchAreaMarkup(state.referencePoint) + '<div class="pmt-tracking-point" id="pmt-preview-point" style="left:' + (state.referencePoint.x * 100).toFixed(3) + '%;top:' + (state.referencePoint.y * 100).toFixed(3) + '%"></div>' : "") + '<div class="pmt-preview-status" id="pmt-preview-status">' + escapeHtml(t("readyToAnalyze")) + '</div>'
      : state.preview
      ? '<img class="pmt-preview-image" src="' + escapeHtml(state.preview.url) + '" alt="' + escapeHtml(t("inImageAlt")) + '">' + (multiPointMode
        ? state.referenceCorners.map(searchAreaMarkup).join("") + surfaceCornersMarkup(state.referenceCorners, true)
        : state.referencePoint ? searchAreaMarkup(state.referencePoint) + '<div class="pmt-tracking-point" style="left:' + (state.referencePoint.x * 100).toFixed(3) + '%;top:' + (state.referencePoint.y * 100).toFixed(3) + '%"></div>' : "")
      : '<div class="pmt-preview-grid"></div><div class="pmt-preview-copy">' + escapeHtml(t("emptyPreview")) + '</div>';
    rootNode.innerHTML = [
      '<div class="pmt-shell">',
      '  <div class="pmt-header">',
      '    <div class="pmt-title-line"><h1 class="pmt-title">Motion Tracker</h1>' + buttonMarkup("pmt-open-product-page", "By cyrilplugin.com", ["pmt-byline"], false) + '</div>',
      '    <div class="pmt-header-tools">' + buttonMarkup("pmt-show-release", "v" + root.PMT_VERSION, ["pmt-version", "pmt-button-compact"], false) + buttonMarkup("pmt-toggle-language", t("languageButton"), ["pmt-button-compact"], false) + '</div>',
      '  </div>',
      updateState.available ? '  ' + buttonMarkup("pmt-download-update", t("updateAvailable", { version: updateState.latestVersion, platform: updateState.platformLabel }), ["pmt-update-banner", "pmt-button-full"], false) : '',
      '  <div class="pmt-banner" data-tone="' + banner.tone + '">' + escapeHtml(banner.text) + '</div>',
      '  <div class="pmt-card">',
      '    <h2 class="pmt-card-title">' + escapeHtml(t("sourceTitle")) + '</h2>',
      '    <div class="pmt-slot">',
      '      <div class="pmt-slot-copy"><div class="pmt-label">' + escapeHtml(t("sourceClip")) + '</div><div class="pmt-value">' + escapeHtml(clipLabel(state.source, t("noClip"))) + '</div></div>',
      '    </div>',
      '    <div class="pmt-actions pmt-source-actions">' + buttonMarkup("pmt-capture-source", state.operation === "preparation" ? (state.cancelRequested ? t("stoppingPreparation") : t("stopPreparation")) : t("capturePrepare"), [], state.busy && state.operation !== "preparation" || state.cancelRequested) + (MASK_TRACKING_ENABLED ? buttonMarkup("pmt-mask-quick-start", t("maskQuickStart"), ["pmt-button-primary"], state.busy) : "") + '</div>',
      isMaskMode() && state.operation === "analysis" ? '    <div class="pmt-actions">' + buttonMarkup("pmt-mask-cancel", t("cancelAnalysis"), [], state.cancelRequested) + '</div>' : '',
      state.source && !isMaskMode() ? '    <div class="pmt-label">' + escapeHtml(t("video")) + ': ' + escapeHtml(mediaLabel(state.media)) + '</div>' : '',
      !isMaskMode() && getFrameRateWarning() ? '    <div class="pmt-rate-warning">' + escapeHtml(getFrameRateWarning()) + '</div>' : '',
      state.source && !isMaskMode() && !state.media && nativeStatus.available ? '    <div class="pmt-label">' + escapeHtml(t("sourcePathUnavailable")) + '</div>' + buttonMarkup("pmt-choose-source-media", t("chooseSourceFile"), ["pmt-button-full"], state.busy) : '',
      state.source && !isMaskMode() ? '    <div class="pmt-settings"><div class="pmt-label">' + escapeHtml(t("trackingMode")) + '</div><div class="pmt-actions">' + buttonMarkup("pmt-mode-point", t("pointMode"), state.trackingMode === "point" ? ["pmt-button-selected"] : [], !canPrepare, state.trackingMode === "point") + buttonMarkup("pmt-mode-two-point", t("twoPointMode"), twoPointMode ? ["pmt-button-selected"] : [], !canPrepare, twoPointMode) + buttonMarkup("pmt-mode-surface", t("surfaceMode"), surfaceMode ? ["pmt-button-selected"] : [], !canPrepare, surfaceMode) + '</div></div>' : '',
      state.source && !isMaskMode() ? '    <div class="pmt-settings"><div class="pmt-label" id="pmt-search-radius-label">' + escapeHtml(t("searchArea", { value: state.searchRadius })) + '</div><sp-slider class="pmt-setting-slider" id="pmt-search-radius" min="5" max="40" step="1" value="' + String(state.searchRadius) + '"' + (canPrepare ? '' : ' disabled') + ' aria-label="' + escapeHtml(t("searchArea", { value: state.searchRadius })) + '"></sp-slider></div>' : '',
      state.source && isMaskMode() ? '    <div class="pmt-label">' + escapeHtml(t("maskHelp")) + '</div>' : '',
      state.source && surfaceMode ? '    <div class="pmt-settings"><div class="pmt-label" id="pmt-surface-feature-count-label">' + escapeHtml(t("surfaceDetail", { value: state.surfaceFeatureCount })) + '</div><div class="pmt-label">' + escapeHtml(t("surfaceDetailHelp")) + '</div><sp-slider class="pmt-setting-slider" id="pmt-surface-feature-count" min="80" max="400" step="20" value="' + String(state.surfaceFeatureCount) + '"' + (canPrepare ? '' : ' disabled') + ' aria-label="' + escapeHtml(t("surfaceDetail", { value: state.surfaceFeatureCount })) + '"></sp-slider></div>' : '',
      state.source && !isMaskMode() ? '    <div class="pmt-settings"><div class="pmt-label" id="pmt-confidence-threshold-label">' + escapeHtml(t("confidenceThreshold", { value: Math.round(state.confidenceThreshold * 100) })) + '</div><sp-slider class="pmt-setting-slider" id="pmt-confidence-threshold" min="0.1" max="1" step="0.05" value="' + String(state.confidenceThreshold) + '"' + (canPrepare ? '' : ' disabled') + ' aria-label="' + escapeHtml(t("confidenceThreshold", { value: Math.round(state.confidenceThreshold * 100) })) + '"></sp-slider></div>' : '',
      '  </div>',
      '  <div class="pmt-card"' + (isMaskMode() ? ' style="display:none"' : '') + '>',
      '    <h2 class="pmt-card-title">' + escapeHtml(t("previewTitle")) + '</h2>',
       '    <div class="pmt-preview" id="pmt-preview" data-ready="' + String(Boolean(hasInitialPreview() || playbackFrame)) + '">' + previewContent + '</div>',
      playbackFrame ? '    <div class="pmt-preview-navigation"><div class="pmt-label">' + escapeHtml(t("previewNavigation")) + '</div><sp-slider class="pmt-preview-slider" id="pmt-preview-slider" min="0" max="' + String(Math.max(0, state.trackingPreview.frames.length - 1)) + '" step="1" value="' + String(state.previewFrameIndex) + '"' + (canPlayPreview ? '' : ' disabled') + ' aria-label="' + escapeHtml(t("previewNavigation")) + '"></sp-slider></div>' : '',
      playbackFrame ? '    <div class="pmt-uncertain-review">' + uncertainMarkersMarkup(uncertainIndexes, state.trackingPreview.frames.length) + '</div>' : '',
      playbackFrame && state.tracking ? '    <div class="pmt-label">' + escapeHtml(twoPointMode ? t("twoPointReview") : surfaceMode ? t("surfaceCorrectionHelp") : t("correctionHelp")) + '</div>' : '',
       !state.tracking && multiPointMode && hasInitialPreview() ? '    <div class="pmt-label">' + escapeHtml(twoPointMode ? t("twoPointHelp") : t("surfaceHelp")) + ' (' + String(state.referenceCorners.length) + (twoPointMode ? '/2)</div>' : '/4)</div>') : '',
      '    <div class="pmt-actions">',
      '      ' + buttonMarkup("pmt-analyze", analyzeLabel, ["pmt-button-primary"], !canAnalyze),
      state.operation === "analysis" ? '      ' + buttonMarkup("pmt-cancel-analysis", t("cancelAnalysis"), [], state.cancelRequested) : '',
      '      ' + buttonMarkup("pmt-play-preview", state.previewPlaying ? t("pause") : t("play"), [], !canPlayPreview),
      !multiPointMode && !isMaskMode() ? '      ' + buttonMarkup("pmt-reverse-tracking", t("reverseTracking"), ["pmt-button-primary"], !canApplyTracking) : '',
      multiPointMode ? '      ' + buttonMarkup("pmt-reset-surface", t("resetSurface"), [], !state.referenceCorners.length || state.busy) : '',
      state.operation === "preview" ? '      ' + buttonMarkup("pmt-skip-preview", t("skipPreview"), [], state.previewSkipRequested) : '',
      !playbackFrame && state.preview && (state.operation === "" || state.operation === "analysis") ? '      ' + buttonMarkup("pmt-toggle-preview-generation", state.previewGenerationSkipped ? t("previewSkippedBefore") : t("skipPreviewBefore"), state.previewGenerationSkipped ? ["pmt-button-primary"] : [], false) : '',
      playbackFrame ? '      ' + buttonMarkup("pmt-next-uncertain", t("nextUncertain"), [], !uncertainIndexes.length || state.busy) : '',
      '    </div>',
      state.previewGenerationDeferred ? '    <div class="pmt-label">' + escapeHtml(t("longPreviewWarning", { count: state.previewBuildTotal })) + '</div>' + buttonMarkup("pmt-generate-long-preview", t("generatePreview"), ["pmt-button-full", "pmt-button-primary"], state.busy) : '',
      playbackFrame && state.tracking && !twoPointMode ? '    <div class="pmt-actions">' + buttonMarkup("pmt-retrack-before", t("retrackBefore"), [], !hasCorrection || state.previewFrameIndex <= 0) + buttonMarkup("pmt-retrack-from-here", t("retrackAfter"), [], !canRetrack) + '</div>' : '',
      '  </div>',
      '  <div class="pmt-card">',
      '    <h2 class="pmt-card-title">' + escapeHtml(t("applyTitle")) + '</h2>',
      '    <div class="pmt-label">' + escapeHtml(twoPointMode ? t("twoPointApplyHelp") : surfaceMode ? t("applySurfaceHelp") : t("applyHelp")) + '</div>',
      (twoPointMode || isMaskMode()) ? '    <div class="pmt-actions">' + buttonMarkup("pmt-two-rotation", (state.twoPointRotation ? "✓  " : "○  ") + t("twoPointRotation"), state.twoPointRotation ? ["pmt-button-selected"] : [], state.busy, state.twoPointRotation) + buttonMarkup("pmt-two-scale", (state.twoPointScale ? "✓  " : "○  ") + t("twoPointScale"), state.twoPointScale ? ["pmt-button-selected"] : [], state.busy, state.twoPointScale) + '</div>' : '',
      canApplyTracking ? '    <div class="pmt-label">' + escapeHtml(t("selectDestination")) + '</div>' : '',
      '    ' + buttonMarkup("pmt-apply-tracking", surfaceMode ? t("applySurfacePerspective") : t("applyTrajectory"), canApplyTracking ? ["pmt-button-full", "pmt-button-primary"] : ["pmt-button-full"], !canApplyTracking),
      '  </div>',
      '  <div class="pmt-card">',
      '    <div class="pmt-card-header"><h2 class="pmt-card-title">' + escapeHtml(t("diagnostics")) + '</h2>' + buttonMarkup("pmt-copy-log", t("copy"), ["pmt-button-compact"], false) + '</div>',
      '    <div class="pmt-label">' + escapeHtml(t("nativeEngine")) + ': ' + escapeHtml(nativeLabel) + '</div>',
      '    <div class="pmt-log" id="pmt-log" role="log" tabindex="0">' + escapeHtml(state.log.join("\n")) + '</div>',
      '  </div>',
      '</div>',
      releaseMessageVisible ? '<div class="pmt-release-overlay"><div class="pmt-release-dialog" role="dialog" aria-modal="true" aria-labelledby="pmt-release-title"><h2 id="pmt-release-title">' + escapeHtml(t("releaseTitle")) + ' · ' + escapeHtml(root.PMT_VERSION) + '</h2><div class="pmt-release-message">' + escapeHtml(releaseMessageText()) + '</div>' + buttonMarkup("pmt-close-release", t("releaseClose"), ["pmt-button-primary"], false) + '</div></div>' : ''
    ].join("");
    if (releaseMessageVisible) {
      bindButton(rootNode, "pmt-close-release", () => closeReleaseMessage(rootNode));
      const closeButton = rootNode.querySelector("#pmt-close-release");
      if (closeButton && typeof closeButton.focus === "function") closeButton.focus();
      return;
    }
    bindEvents(rootNode);
    bindVideoPreview(rootNode);
    const logArea = rootNode.querySelector("#pmt-log");
    if (logArea) {
      // Keep the latest diagnostic visible while preserving manual text selection.
      logArea.scrollTop = logArea.scrollHeight;
    }
  }

  // Yield once after rendering so Premiere can visibly paint the analysis state before native work begins.
  function waitForPanelPaint() {
    return new Promise((resolve) => setTimeout(resolve, 30));
  }

  // Repeat one deferred render only after source preparation because Premiere can miss that first exported image paint.
  function refreshAfterHostWork(rootNode, repeatRender) {
    render(rootNode);
    if (repeatRender) {
      setTimeout(() => {
        render(rootNode);
      }, 60);
    }
  }

  // Update only the banner while Premiere exports review images so diagnostics stay mounted and selectable.
  function updatePreviewBuildStatus(rootNode) {
    const banner = rootNode.querySelector(".pmt-banner");
    if (banner) {
      banner.textContent = state.previewSkipRequested ? t("skippingPreview") : t("preparingPreview", { count: state.previewBuildCount, total: state.previewBuildTotal });
    }
  }

  // Swap between two loaded PNG elements, keeping the last painted image visible until the next one is ready.
  function showTrackingPreviewFrame(rootNode, frameIndex, nativeFrameReady) {
    const frames = state.trackingPreview && state.trackingPreview.frames;
    if (!frames || !frames.length) {
      return Promise.resolve(false);
    }
    const requestedIndex = Math.min(frames.length - 1, Math.max(0, Math.round(Number(frameIndex) || 0)));
    if (state.nativePreview && !nativeFrameReady && !frames[requestedIndex].url) {
      // Decode only the requested original-media frame, avoiding a slow pre-rendered sequence.
      return renderNativePreviewFrame(Number(frames[requestedIndex].seconds)).then((preview) => {
        frames[requestedIndex].url = preview.url;
        return showTrackingPreviewFrame(rootNode, requestedIndex, true);
      }).catch((error) => {
        addLog("Native preview frame failed for slider index " + requestedIndex + ": " + (error && error.message ? error.message : String(error)));
        return false;
      });
    }
    const nextBuffer = state.previewActiveBuffer === "a" ? "b" : "a";
    const activeImage = rootNode.querySelector("#pmt-tracking-image-" + state.previewActiveBuffer);
    const nextImage = rootNode.querySelector("#pmt-tracking-image-" + nextBuffer);
    if (!activeImage || !nextImage) {
      return Promise.resolve(false);
    }
    const request = state.previewPaintRequest + 1;
    state.previewPaintRequest = request;
    return new Promise((resolve) => {
      const swapWhenReady = () => {
        if (request !== state.previewPaintRequest) {
          resolve(false);
          return;
        }
        const frame = frames[requestedIndex];
        nextImage.classList.add("pmt-preview-buffer-active");
        activeImage.classList.remove("pmt-preview-buffer-active");
        state.previewActiveBuffer = nextBuffer;
        state.previewFrameIndex = requestedIndex;
        if (!state.tracking) {
          // Before analysis, this slider chooses the exact source frame that anchors both tracking directions.
          state.referenceSeconds = Number(frame.seconds);
        }
        const correction = state.correction && state.correction.frameIndex === requestedIndex ? state.correction.point : frame;
        const point = rootNode.querySelector("#pmt-preview-point");
        const searchArea = rootNode.querySelector(".pmt-search-area");
        const status = rootNode.querySelector("#pmt-preview-status");
        const slider = rootNode.querySelector("#pmt-preview-slider");
        if (!hasMultiplePoints() && point) {
          point.style.left = (Number(correction.x) * 100).toFixed(3) + "%";
          point.style.top = (Number(correction.y) * 100).toFixed(3) + "%";
        }
        if (!hasMultiplePoints() && searchArea) {
          searchArea.style.left = (Number(correction.x) * 100).toFixed(3) + "%";
          searchArea.style.top = (Number(correction.y) * 100).toFixed(3) + "%";
        }
        const surfaceCorners = hasMultiplePoints() ? (state.tracking ? surfaceCornersForPreview(frame) : state.referenceCorners) : null;
        if (hasMultiplePoints() && Array.isArray(surfaceCorners)) {
          // Keep the translucent surface polygon in lockstep with the four tracked corner handles.
          const polygon = rootNode.querySelector("#pmt-surface-polygon");
          if (polygon) {
            polygon.setAttribute("points", surfacePolygonPoints(surfaceCorners));
          }
          Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-surface-corner"), (cornerElement) => {
            const cornerIndex = Number(cornerElement.getAttribute("data-surface-corner"));
            const corner = surfaceCorners[cornerIndex];
            if (corner) {
              cornerElement.style.left = (Number(corner.x) * 100).toFixed(3) + "%";
              cornerElement.style.top = (Number(corner.y) * 100).toFixed(3) + "%";
            }
          });
          Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-search-area"), (searchArea, index) => {
            const corner = surfaceCorners[index];
            if (corner) {
              searchArea.style.left = (Number(corner.x) * 100).toFixed(3) + "%";
              searchArea.style.top = (Number(corner.y) * 100).toFixed(3) + "%";
            }
          });
        }
        if (status) {
          status.textContent = t("trackingPreview", { current: requestedIndex + 1, total: frames.length, confidence: confidencePercent(frame) });
        }
        if (slider) {
          slider.value = String(requestedIndex);
        }
        resolve(true);
      };
      nextImage.onload = swapWhenReady;
      nextImage.onerror = () => {
        addLog("Preview image paint failed for slider index " + requestedIndex + ".");
        resolve(false);
      };
      // Leave an explicit breadcrumb if UXP decodes a PNG but does not dispatch its image completion event.
      setTimeout(() => {
        if (request === state.previewPaintRequest && state.previewFrameIndex !== requestedIndex) {
          addLog("Preview image paint timeout for slider index " + requestedIndex + ".");
          resolve(false);
        }
      }, 2500);
      nextImage.src = frames[requestedIndex].url;
    });
  }

  // Match the source frame rate while retaining a conservative fallback for incomplete media metadata.
  function getTrackingPreviewFrameDelay() {
    const framesPerSecond = Number(state.media && state.media.framesPerSecond);
    return Number.isFinite(framesPerSecond) && framesPerSecond > 0
      ? Math.max(16, Math.round(1000 / framesPerSecond))
      : 83;
  }

  // Advance cached original-media frames on the source clock, subtracting image paint time from the next wait.
  function scheduleTrackingPreviewFrame(rootNode, delayMilliseconds) {
    const requestedDelay = Number.isFinite(delayMilliseconds) ? Math.max(0, delayMilliseconds) : getTrackingPreviewFrameDelay();
    previewPlaybackTimer = setTimeout(() => {
      if (!state.previewPlaying || !state.trackingPreview) {
        previewPlaybackTimer = null;
        return;
      }
      const paintStartedAt = Date.now();
      showTrackingPreviewFrame(rootNode, (state.previewFrameIndex + 1) % state.trackingPreview.frames.length).then((painted) => {
        if (!painted) addLog("Native preview playback stopped because the next frame was not painted.");
        if (painted && state.previewPlaying) {
          // Keep the frame-to-frame cadence close to the original media even when UXP spends time swapping PNG buffers.
          scheduleTrackingPreviewFrame(rootNode, getTrackingPreviewFrameDelay() - (Date.now() - paintStartedAt));
        }
      }).catch((error) => addLog("Native preview playback error: " + (error && error.message ? error.message : String(error))));
    }, requestedDelay);
  }

  // Keep the direct source video live by default; PNG review remains an opt-in fallback for hosts that cannot paint video.
  async function buildTrackingPreview(rootNode) {
    const samples = Array.isArray(state.tracking) ? state.tracking.slice() : [];
    if (state.nativePreview) {
      state.trackingPreview = { frames: samples.map((sample) => ({ url: String(sample.previewUrl || state.preview.url), width: state.preview.width, height: state.preview.height, frame: Number(sample.frame), seconds: Number(sample.seconds), x: Number(sample.x), y: Number(sample.y), corners: Array.isArray(sample.corners) ? sample.corners.map((corner) => ({ x: Number(corner.x), y: Number(corner.y) })) : null, confidence: Number(sample.confidence), valid: sample.valid !== false })) };
      state.previewFrameIndex = 0;
      addLog("Native source preview ready: " + samples.length + " tracking samples available without Premiere PNG export.");
      return true;
    }
    if (state.previewGenerationSkipped) {
      // Honor the choice made before analysis completes without mounting or exporting preview PNGs.
      addLog("Tracking preview generation skipped by user.");
      return false;
    }
    if (samples.length > 600 && !state.previewGenerationConfirmed) {
      // Require an explicit decision before a long full-frame preview can consume substantial temporary storage.
      state.previewGenerationDeferred = true;
      state.previewBuildTotal = samples.length;
      addLog("Preview generation requires confirmation for " + samples.length + " images.");
      return false;
    }
    state.previewGenerationDeferred = false;
    const frames = [];
    state.operation = "preview";
    state.previewBuildCount = 0;
    state.previewBuildTotal = samples.length;
    state.previewSkipRequested = false;
    render(rootNode);
    await waitForPanelPaint();
    for (let index = 0; index < samples.length; index += 1) {
      if (state.previewSkipRequested) {
        addLog("Tracking preview skipped.");
        return false;
      }
      const sample = samples[index];
      let exported;
      try {
        exported = await root.PMT_PREMIERE.exportTrackingPreviewFrame(Number(sample.seconds), index, () => state.previewSkipRequested);
      } catch (error) {
        if (state.previewSkipRequested) {
          addLog("Tracking preview skipped.");
          return false;
        }
        throw error;
      }
      frames.push({ url: exported.url, width: exported.width, height: exported.height, frame: Number(sample.frame), seconds: Number(sample.seconds), x: Number(sample.x), y: Number(sample.y), corners: Array.isArray(sample.corners) ? sample.corners.map((corner) => ({ x: Number(corner.x), y: Number(corner.y) })) : null, confidence: Number(sample.confidence), valid: sample.valid !== false });
      state.previewBuildCount = index + 1;
      updatePreviewBuildStatus(rootNode);
    }
    state.trackingPreview = { frames };
    state.previewFrameIndex = 0;
    addLog("Tracking preview ready: " + frames.length + " rendered images.");
    return true;
  }

  // Let the user skip remaining PNG exports without interrupting the completed tracking trajectory.
  function skipTrackingPreview(rootNode) {
    state.previewSkipRequested = true;
    // Invalidate the pending image swap immediately, even while Premiere finishes its current frame export.
    state.previewPaintRequest += 1;
    updatePreviewBuildStatus(rootNode);
  }

  // Let users opt out before tracking completes, while preserving the existing in-progress export skip action.
  function togglePreviewGeneration(rootNode) {
    state.previewGenerationSkipped = !state.previewGenerationSkipped;
    addLog(state.previewGenerationSkipped ? "Tracking preview generation will be skipped." : "Tracking preview generation enabled.");
    render(rootNode);
  }

  // Resume a deliberately confirmed long preview after tracking has already completed successfully.
  async function generateDeferredPreview(rootNode) {
    if (!state.previewGenerationDeferred || state.busy) {
      return;
    }
    state.previewGenerationConfirmed = true;
    state.busy = true;
    try {
      await buildTrackingPreview(rootNode);
    } catch (error) {
      clearTrackingPreview();
      addLog("Preview unavailable: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      state.operation = "";
      refreshAfterHostWork(rootNode, false);
    }
  }

  // Summarize Premiere's source-item diagnostics without exposing NAS paths in the copied support log.
  function sourcePathDiagnostic(clip) {
    const details = clip && clip.sourceDiagnostics ? clip.sourceDiagnostics : {};
    const flags = [];
    if (details.isOffline) flags.push("offline");
    if (details.isSequence) flags.push("sequence/nest");
    if (details.isMulticam) flags.push("multicam");
    if (details.isMerged) flags.push("merged clip");
    if (details.hasProxy) flags.push("proxy attached");
    if (details.contentType) flags.push("content type " + details.contentType);
    return flags.length ? flags.join(" · ") : "no compatible file-backed media type reported";
  }

  // Toggle image playback without rebuilding the panel or its diagnostics section.
  function toggleTrackingPreview(rootNode) {
    const video = rootNode.querySelector("#pmt-preview-video");
    if (video && state.previewVideo && !state.videoUnavailable) {
      if (video.paused) {
        addLog("Source video play requested by user.");
        state.previewPlaying = true;
        Promise.resolve(video.play()).catch((error) => addLog("Source video play rejected: " + (error && error.message ? error.message : String(error))));
      } else {
        video.pause();
        state.previewPlaying = false;
        addLog("Source video paused by user.");
      }
      const button = rootNode.querySelector("#pmt-play-preview");
      if (button) button.textContent = state.previewPlaying ? t("pause") : t("play");
      return;
    }
    state.previewPlaying = !state.previewPlaying;
    if (state.previewPlaying) {
      const frameDelay = getTrackingPreviewFrameDelay();
      const framesPerSecond = Number(state.media && state.media.framesPerSecond);
      addLog("Native preview playback: target " + (Number.isFinite(framesPerSecond) && framesPerSecond > 0 ? framesPerSecond.toFixed(3) : "12.000") + " fps · " + frameDelay + " ms/frame.");
      scheduleTrackingPreviewFrame(rootNode, 0);
    } else if (previewPlaybackTimer) {
      clearTimeout(previewPlaybackTimer);
      previewPlaybackTimer = null;
    }
    const button = rootNode.querySelector("#pmt-play-preview");
    if (button) {
      button.textContent = state.previewPlaying ? t("pause") : t("play");
    }
  }

  // Jump to the next flagged review image and wrap to the first marker after the end of the preview.
  function showNextUncertainPreview(rootNode) {
    const indexes = getPreviewUncertainIndexes();
    if (!indexes.length) {
      return;
    }
    const nextIndex = indexes.find((index) => index > state.previewFrameIndex);
    showTrackingPreviewFrame(rootNode, nextIndex === undefined ? indexes[0] : nextIndex);
  }

  // Read the sequence range and prefer its original media file over an exported still-image fallback.
  async function prepareSourceRange(rootNode) {
    state.range = await root.PMT_PREMIERE.getActiveRange();
    if (state.cancelRequested) throw new Error("Preparation cancelled.");
    // A fresh preparation must never point native decoding at a prior source cache, even after manual file selection.
    state.nativePreview = null;
    state.tracking = null;
    state.liveSamples = [];
    state.analysisTaskId = "";
    state.analysisSampleIndex = 0;
    state.analysisTotalFrames = 0;
    clearTrackingPreview();
    addLog("Sequence range: " + state.range.inPoint.seconds.toFixed(3) + " s → " + state.range.outPoint.seconds.toFixed(3) + " s");
    // Keep a usable centre-point default even when the direct file preview is unavailable.
    state.referencePoint = { x: 0.5, y: 0.5 };
    state.referenceCorners = [];
    state.previewVideo = null;
    state.videoUnavailable = true;
    try {
      const previewRange = getPreviewVideoRange();
      if (!previewRange) throw new Error("The source media range is unavailable.");
      state.preparationTotalFrames = Math.max(1, Math.ceil((previewRange.endSeconds - previewRange.startSeconds) * Number(state.media && state.media.framesPerSecond || 0)) + 1);
      if (previewRange.usesClipRange) {
        // Do not reuse the unrelated sequence In-point image when a newly selected clip sits outside its markers.
        addLog("Sequence In/Out does not overlap this source; preparing the selected clip's visible range instead.");
      }
      // Decode the range only once: its first cached frame also replaces the former separate, slow In-frame seek.
      const previewFolder = await prepareNativePreviewCache(previewRange.startSeconds, previewRange.endSeconds);
      state.liveSamples = [];
      state.analysisSampleIndex = 0;
      state.analysisTaskId = await root.PMT_NATIVE.startPreviewCache(state.source.mediaPath, previewRange.startSeconds, previewRange.endSeconds, previewFolder);
      addLog("Native reference preview cache in progress…");
      const cachedFrames = await collectLiveTracking(rootNode, state.analysisTaskId);
      state.analysisTaskId = "";
      const previewWidth = Math.min(960, Number(state.media && state.media.width) || 960);
      const previewHeight = Math.max(1, Math.round((Number(state.media && state.media.height) || 540) * previewWidth / Math.max(1, Number(state.media && state.media.width) || 960)));
      state.trackingPreview = { frames: cachedFrames.map((sample) => ({ url: String(sample.previewUrl || ""), width: previewWidth, height: previewHeight, frame: Number(sample.frame), seconds: Number(sample.seconds), x: 0.5, y: 0.5, confidence: 1, valid: true })) };
      const firstCachedFrame = state.trackingPreview.frames[0];
      if (!firstCachedFrame || !firstCachedFrame.url) throw new Error("The native preview cache did not provide an initial frame.");
      // Keep one representative frame for native-review fallbacks without decoding the source a second time.
      state.preview = { url: firstCachedFrame.url, fileName: "pmt-native-track-" + firstCachedFrame.frame + ".png", width: previewWidth, height: previewHeight, seconds: firstCachedFrame.seconds };
      state.previewFrameIndex = 0;
      state.referenceSeconds = Number(state.trackingPreview.frames[0] && state.trackingPreview.frames[0].seconds || previewRange.startSeconds);
      addLog("Native reference preview ready: " + state.trackingPreview.frames.length + " frames. Choose a frame, then place the tracking reference.");
    } catch (nativePreviewError) {
      if (isTrackingCancellation(nativePreviewError)) {
        // Cancellation is final for this preparation: never replace it with an unrelated Premiere still image.
        throw nativePreviewError;
      }
      state.preview = null;
      addLog("Native source preview unavailable: " + (nativePreviewError && nativePreviewError.message ? nativePreviewError.message : String(nativePreviewError)) + ". Trying Premiere still image fallback.");
      await loadStillPreviewFallback(rootNode, "no direct source video URL");
    }
    const session = root.PMT_SESSION.createSession({
      sequenceId: state.range.sequenceId,
      source: state.source,
      range: { inTicks: state.range.inPoint.ticks, outTicks: state.range.outPoint.ticks },
      referencePoint: { x: 0.5, y: 0.5 }
    });
    addLog("Session prepared: " + session.id);
  }

  // Capture the selected source, inspect it, and immediately prepare its sequence range in one action.
  async function captureAndPrepare(rootNode) {
    // The general preparation returns from mask mode to the normal point/surface workflow.
    if (isMaskMode()) {
      state.trackingMode = "point";
      state.tracking = null;
      state.source = null;
      state.range = null;
      state.preview = null;
      clearTrackingPreview();
    }
    state.busy = true;
    state.operation = "preparation";
    state.preparationTotalFrames = 0;
    state.cancelRequested = false;
    render(rootNode);
    try {
      const clip = await root.PMT_PREMIERE.captureSelectedClip();
      if (state.cancelRequested) throw new Error("Preparation cancelled.");
      state.source = clip;
      state.media = null;
      state.range = null;
      state.preview = null;
      state.nativePreview = null;
      state.previewVideo = null;
      state.videoUnavailable = false;
      state.referencePoint = null;
      state.referenceCorners = [];
      state.tracking = null;
      state.liveSamples = [];
      state.analysisTaskId = "";
      state.analysisSampleIndex = 0;
      clearTrackingPreview();
      addLog("Source captured: " + clip.name);
      addLog("Source descriptor: origin " + clip.mediaPathOrigin + " · proxy " + String(Boolean(clip.sourceDiagnostics && clip.sourceDiagnostics.hasProxy)) + " · offline " + String(Boolean(clip.sourceDiagnostics && clip.sourceDiagnostics.isOffline)) + " · speed " + String(clip.speed) + ".");
      if (!clip.mediaPath) {
        addLog("Warning: Premiere did not return a usable media path for this source (" + sourcePathDiagnostic(clip) + ").");
      } else {
        if (clip.mediaPathOrigin === "proxy") {
          addLog(t("sourceUsesProxy"));
        }
        const nativeStatus = await root.PMT_NATIVE.initialize();
        if (!nativeStatus.available) {
          addLog("OpenCV reading unavailable: " + (nativeStatus.error || "addon not loaded"));
        } else {
          state.media = await root.PMT_NATIVE.inspectMedia(clip.mediaPath);
          if (state.cancelRequested) throw new Error("Preparation cancelled.");
          addLog("OpenCV media: " + mediaLabel(state.media) + ".");
        }
      }
      // Premiere versions may report normal speed as either a 1x factor or 100 percent.
      if (![1, 100].includes(clip.speed) || clip.reversed) {
        addLog("Warning: time remapping will be rejected in this first V1.");
      }
      await prepareSourceRange(rootNode);
    } catch (error) {
      addLog(isTrackingCancellation(error) ? "Preparation cancelled by user." : "Error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      state.operation = "";
      state.preparationTotalFrames = 0;
      state.cancelRequested = false;
      refreshAfterHostWork(rootNode, true);
    }
  }

  // Capture only the selected clip and sequence range; masked-frame tracking does not decode a source preview.
  async function trackSelectedMask(rootNode) {
    if (!MASK_TRACKING_ENABLED || state.busy) return;
    state.trackingMode = "mask";
    state.busy = true;
    state.operation = "preparation";
    state.cancelRequested = false;
    state.source = null;
    state.range = null;
    state.media = null;
    state.preview = null;
    state.nativePreview = null;
    state.previewVideo = null;
    state.tracking = null;
    state.referencePoint = null;
    state.referenceCorners = [];
    state.liveSamples = [];
    state.analysisTaskId = "";
    clearTrackingPreview();
    render(rootNode);
    let ready = false;
    try {
      await waitForPanelPaint();
      const clip = await root.PMT_PREMIERE.captureSelectedClip();
      if (state.cancelRequested) throw new Error("Preparation cancelled.");
      const range = await root.PMT_PREMIERE.getActiveRange();
      if (clip.sequenceId !== range.sequenceId) throw new Error("La séquence active a changé pendant la capture.");
      const nativeStatus = await root.PMT_NATIVE.initialize();
      if (!nativeStatus.available) throw new Error(nativeStatus.error || "Le moteur natif est indisponible.");
      if (state.cancelRequested) throw new Error("Preparation cancelled.");
      state.source = clip;
      state.range = range;
      addLog("Mask source captured: " + clip.name + ". No source preview preparation needed.");
      ready = true;
    } catch (error) {
      addLog(isTrackingCancellation(error) ? "Preparation cancelled by user." : "Mask tracking error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      state.operation = "";
      state.cancelRequested = false;
      render(rootNode);
    }
    if (ready) await analyzeMaskTracking(rootNode);
  }

  // Inspect a manually selected source file and keep the captured sequence range ready for analysis.
  async function chooseSourceMedia(rootNode) {
    if (!state.source || state.busy) {
      return;
    }
    state.busy = true;
    state.operation = "preparation";
    state.preparationTotalFrames = 0;
    render(rootNode);
    try {
      const selected = await root.PMT_PREMIERE.chooseSourceMediaFile();
      if (!selected) {
        addLog("Manual source selection cancelled.");
        return;
      }
      state.source.mediaPath = selected.mediaPath;
      state.source.mediaPathOrigin = "manual";
      const nativeStatus = await root.PMT_NATIVE.initialize();
      if (!nativeStatus.available) {
        throw new Error(nativeStatus.error || "OpenCV media reading is unavailable.");
      }
      state.media = await root.PMT_NATIVE.inspectMedia(selected.mediaPath);
      addLog("Manual source file selected: " + selected.fileName + ".");
      addLog("OpenCV media: " + mediaLabel(state.media) + ".");
      state.previewVideo = await root.PMT_PREMIERE.getSourcePreviewVideo();
      state.videoUnavailable = false;
      addLog("Direct source video updated after manual selection: " + state.previewVideo.fileName + ".");
      // Rebuild the local PNG cache so manual NAS/nested sources never reuse the prior fallback preview.
      await prepareSourceRange(rootNode);
    } catch (error) {
      addLog("Manual source error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      state.operation = "";
      state.preparationTotalFrames = 0;
      refreshAfterHostWork(rootNode, false);
    }
  }

  // Convert a mouse or keyboard pointer event into a normalized point inside the visible preview frame.
  function getPreviewSelectionPoint(rootNode, event) {
    const preview = rootNode.querySelector("#pmt-preview");
    if (!preview || !state.source || !state.range || typeof preview.getBoundingClientRect !== "function") {
      return null;
    }
    const bounds = preview.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      return null;
    }
    return root.PMT_SESSION.normalizePoint({
      x: (Number(event.clientX) - bounds.left) / bounds.width,
      y: (Number(event.clientY) - bounds.top) / bounds.height
    });
  }

  // Store either one point or the next ordered corner from a click inside the exported preview frame.
  function chooseReferencePoint(rootNode, event) {
    const selectedPoint = getPreviewSelectionPoint(rootNode, event);
    if (!selectedPoint) {
      return;
    }
    if (hasMultiplePoints()) {
      if (state.referenceCorners.length >= (isTwoPointMode() ? 2 : 4)) {
        return;
      }
      state.referenceCorners = state.referenceCorners.concat([selectedPoint]);
      addLog("Surface corner " + state.referenceCorners.length + "/4: " + (selectedPoint.x * 100).toFixed(1) + "%, " + (selectedPoint.y * 100).toFixed(1) + "%.");
    } else {
      state.referencePoint = selectedPoint;
      addLog("Tracking point: " + (state.referencePoint.x * 100).toFixed(1) + "%, " + (state.referencePoint.y * 100).toFixed(1) + "%.");
    }
    state.tracking = null;
    state.liveSamples = [];
    // Keep the prepared frame cache mounted while the user refines the reference point or surface.
    state.correction = null;
    render(rootNode);
  }

  // Update one pre-analysis surface corner without changing the other three selected corners.
  function setSurfaceCorner(rootNode, cornerIndex, point) {
    if (!Number.isInteger(cornerIndex) || cornerIndex < 0 || cornerIndex >= state.referenceCorners.length || !point) {
      return false;
    }
    state.referenceCorners = state.referenceCorners.map((corner, index) => index === cornerIndex ? point : corner);
    state.tracking = null;
    state.liveSamples = [];
    return true;
  }

  // Start a review correction from the visible quadrilateral, then replace only the corner the user moved.
  function setSurfaceCorrectionCorner(rootNode, cornerIndex, point) {
    const frame = state.trackingPreview && state.trackingPreview.frames[state.previewFrameIndex];
    if (!frame || !Array.isArray(frame.corners) || frame.corners.length !== 4) {
      return false;
    }
    const correction = state.correction && state.correction.frameIndex === state.previewFrameIndex
      ? state.correction
      : {
        frameIndex: state.previewFrameIndex,
        frame: Number(frame.frame),
        seconds: Number(frame.seconds),
        corners: root.PMT_TRAJECTORY.cloneSurfaceCorners(frame.corners)
      };
    correction.corners[cornerIndex] = point;
    state.correction = correction;
    updateSurfaceSelectionOverlay(rootNode, correction.corners);
    return true;
  }

  // Update only the overlay during a drag so Premiere does not lose the current mouse interaction to a full render.
  function updateSurfaceSelectionOverlay(rootNode, corners) {
    const activeCorners = corners || state.referenceCorners;
    const points = surfacePolygonPoints(activeCorners);
    const polygon = rootNode.querySelector("#pmt-surface-polygon");
    if (polygon) {
      polygon.setAttribute("points", points);
    }
    Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-surface-corner"), (cornerElement) => {
      const cornerIndex = Number(cornerElement.getAttribute("data-surface-corner"));
      const corner = activeCorners[cornerIndex];
      if (corner) {
        cornerElement.style.left = (Number(corner.x) * 100).toFixed(3) + "%";
        cornerElement.style.top = (Number(corner.y) * 100).toFixed(3) + "%";
      }
    });
    Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-search-area"), (searchArea, index) => {
      const corner = activeCorners[index];
      if (corner) {
        searchArea.style.left = (Number(corner.x) * 100).toFixed(3) + "%";
        searchArea.style.top = (Number(corner.y) * 100).toFixed(3) + "%";
      }
    });
  }

  // Drag an existing blue handle with plain mouse events, which remain reliable in Premiere UXP panels.
  function beginSurfaceCornerDrag(rootNode, cornerIndex, event) {
    const reviewFrame = state.trackingPreview && state.trackingPreview.frames[state.previewFrameIndex];
    const editableCorners = state.tracking ? surfaceCornersForPreview(reviewFrame) : state.referenceCorners;
    if (state.busy || !hasMultiplePoints() || (isTwoPointMode() && state.tracking) || !hasInitialPreview() || !editableCorners[cornerIndex]) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const move = (moveEvent) => {
      const point = getPreviewSelectionPoint(rootNode, moveEvent);
      const updated = state.tracking
        ? point && setSurfaceCorrectionCorner(rootNode, cornerIndex, point)
        : point && setSurfaceCorner(rootNode, cornerIndex, point);
      if (updated && !state.tracking) {
        updateSurfaceSelectionOverlay(rootNode);
      }
    };
    const finish = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", finish);
      const corner = state.tracking ? state.correction.corners[cornerIndex] : state.referenceCorners[cornerIndex];
      if (corner) {
        addLog("Surface corner " + (cornerIndex + 1) + (state.tracking ? " corrected" : " adjusted") + ": " + (corner.x * 100).toFixed(1) + "%, " + (corner.y * 100).toFixed(1) + "%." );
      }
      render(rootNode);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", finish);
  }

  // Let keyboard users nudge one selected corner without resetting the complete surface.
  function nudgeSurfaceCorner(rootNode, cornerIndex, event) {
    const changes = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const change = changes[event.key];
    const reviewFrame = state.trackingPreview && state.trackingPreview.frames[state.previewFrameIndex];
    const editableCorners = state.tracking ? surfaceCornersForPreview(reviewFrame) : state.referenceCorners;
    if (!change || state.busy || (isTwoPointMode() && state.tracking) || !editableCorners[cornerIndex]) {
      return;
    }
    event.preventDefault();
    const step = event.shiftKey ? 0.05 : 0.01;
    const current = editableCorners[cornerIndex];
    const point = root.PMT_SESSION.normalizePoint({ x: current.x + change[0] * step, y: current.y + change[1] * step });
    const updated = state.tracking
      ? setSurfaceCorrectionCorner(rootNode, cornerIndex, point)
      : setSurfaceCorner(rootNode, cornerIndex, point);
    if (updated) {
      addLog("Surface corner " + (cornerIndex + 1) + (state.tracking ? " corrected" : " adjusted") + ": " + (point.x * 100).toFixed(1) + "%, " + (point.y * 100).toFixed(1) + "%." );
      render(rootNode);
    }
  }

  // Save a corrected point on the displayed review image without invalidating its already approved prefix.
  function chooseCorrectionPoint(rootNode, event) {
    const preview = rootNode.querySelector("#pmt-preview");
    const frame = state.trackingPreview && state.trackingPreview.frames[state.previewFrameIndex];
    if (!preview || !frame || typeof preview.getBoundingClientRect !== "function") {
      return;
    }
    const bounds = preview.getBoundingClientRect();
    if (!bounds.width || !bounds.height) {
      return;
    }
    if (previewPlaybackTimer) {
      clearTimeout(previewPlaybackTimer);
      previewPlaybackTimer = null;
    }
    state.previewPlaying = false;
    state.correction = {
      frameIndex: state.previewFrameIndex,
      frame: Number(frame.frame),
      seconds: Number(frame.seconds),
      point: root.PMT_SESSION.normalizePoint({
        x: (Number(event.clientX) - bounds.left) / bounds.width,
        y: (Number(event.clientY) - bounds.top) / bounds.height
      })
    };
    addLog("Tracking correction: source frame " + state.correction.frame + " · " + (state.correction.point.x * 100).toFixed(1) + "%, " + (state.correction.point.y * 100).toFixed(1) + "%." );
    render(rootNode);
  }

  // The direct file URL keeps the HTML video clock in the same seconds as native tracking samples.
  function getPreviewVideoTrackingTime(video) {
    return Number(video.currentTime);
  }

  // Move only the overlay and its label while the video decoder stays mounted and continues normal playback.
  function updateVideoPreview(rootNode) {
    const video = rootNode.querySelector("#pmt-preview-video");
    const point = rootNode.querySelector("#pmt-preview-point");
    const status = rootNode.querySelector("#pmt-preview-status");
    if (!video || !point || !status) {
      return;
    }
    const sample = getSampleAtVideoTime(getPreviewVideoTrackingTime(video));
    const fallbackPoint = state.referencePoint || { x: 0.5, y: 0.5 };
    const displayPoint = sample || fallbackPoint;
    point.style.left = (Number(displayPoint.x) * 100).toFixed(3) + "%";
    point.style.top = (Number(displayPoint.y) * 100).toFixed(3) + "%";
    if (state.operation === "analysis") {
      status.textContent = t("liveProgress", { count: state.liveSamples.length });
    } else if (sample) {
      status.textContent = t("trackingPreview", { current: Math.max(1, state.tracking.indexOf(sample) + 1), total: state.tracking.length, confidence: confidencePercent(sample) });
    } else {
      status.textContent = t("readyToAnalyze");
    }
  }

  // Capture every useful media event because Premiere UXP can decode video without painting it.
  function bindVideoPreview(rootNode) {
    const video = rootNode.querySelector("#pmt-preview-video");
    if (!video) {
      return;
    }
    const describeVideo = () => "readyState=" + Number(video.readyState) + " networkState=" + Number(video.networkState) + " current=" + Number(video.currentTime).toFixed(3) + " duration=" + Number(video.duration).toFixed(3) + " paused=" + String(video.paused);
    const logVideoEvent = (name) => addLog("Source video event " + name + ": " + describeVideo());
    const previewRange = getPreviewVideoRange();
    state.previewPlaying = false;
    addLog("Source video mounted: " + String(state.previewVideo.fileName || "unknown") + " · origin " + String(state.previewVideo.origin || "unknown") + " · " + describeVideo());
    const playButton = rootNode.querySelector("#pmt-play-preview");
    if (playButton) playButton.textContent = t("play");
    ["loadstart", "loadedmetadata", "loadeddata", "canplay", "canplaythrough", "play", "playing", "pause", "seeking", "seeked", "waiting", "stalled", "suspend", "ended", "abort", "emptied"].forEach((eventName) => {
      video.addEventListener(eventName, () => logVideoEvent(eventName));
    });
    video.addEventListener("loadedmetadata", () => {
      addLog("Source video metadata: " + Number(video.videoWidth) + " × " + Number(video.videoHeight) + " · duration " + Number(video.duration).toFixed(3) + " s · target range " + (previewRange ? previewRange.startSeconds.toFixed(3) + " → " + previewRange.endSeconds.toFixed(3) + " s" : "unavailable") + ".");
      if (previewRange && Number.isFinite(Number(video.duration)) && previewRange.startSeconds >= 0 && previewRange.startSeconds < Number(video.duration)) {
        video.currentTime = previewRange.startSeconds;
        addLog("Source video seek requested: " + previewRange.startSeconds.toFixed(3) + " s.");
      }
    });
    video.addEventListener("loadeddata", () => {
      updateVideoPreview(rootNode);
    });
    video.addEventListener("play", () => {
      state.previewPlaying = true;
      const button = rootNode.querySelector("#pmt-play-preview");
      if (button) button.textContent = t("pause");
    });
    video.addEventListener("pause", () => {
      state.previewPlaying = false;
      const button = rootNode.querySelector("#pmt-play-preview");
      if (button) button.textContent = t("play");
    });
    video.addEventListener("timeupdate", () => {
      if (previewRange && Number(video.currentTime) >= previewRange.endSeconds) {
        video.pause();
        video.currentTime = previewRange.startSeconds;
        addLog("Source video looped at the selected Out point.");
      }
      updateVideoPreview(rootNode);
    });
    video.addEventListener("error", () => {
      state.videoUnavailable = true;
      const mediaError = video.error;
      const errorCode = mediaError && mediaError.code ? "code " + mediaError.code : "no MediaError code";
      addLog("Source video error: " + errorCode + " · " + describeVideo() + " · URL scheme " + String(video.currentSrc || video.src || "unknown").split(":")[0] + ". Falling back to the Premiere still image.");
      loadStillPreviewFallback(rootNode, "source video failed to load");
    });
    // Explicitly begin loading after listeners are attached so the diagnostic captures every UXP event.
    if (typeof video.load === "function") {
      video.load();
    }
  }

  // Export one still only after the direct original-file path failed, preserving a usable fallback in Premiere UXP.
  async function loadStillPreviewFallback(rootNode, reason) {
    if (state.preview || !state.source) {
      render(rootNode);
      return;
    }
    addLog("Premiere still-image fallback requested: " + reason + ".");
    try {
      state.preview = await root.PMT_PREMIERE.exportPreviewFrame();
      addLog("In-point image fallback loaded: " + state.preview.fileName + " · " + state.preview.width + " × " + state.preview.height + ".");
    } catch (fallbackError) {
      addLog("In-point image fallback failed: " + (fallbackError && fallbackError.message ? fallbackError.message : String(fallbackError)));
    }
    render(rootNode);
  }

  // Wait briefly between progress polls so UXP keeps repainting while OpenCV decodes in its worker thread.
  function waitForTrackingProgress() {
    return new Promise((resolve) => setTimeout(resolve, 100));
  }

  // Refresh the compact status in place while native samples arrive, avoiding a full panel re-render.
  function updateOperationProgress(rootNode) {
    const banner = rootNode.querySelector(".pmt-banner");
    if (!banner) {
      return;
    }
    const progress = getOperationProgress();
    if (!progress.active) return;
    banner.textContent = state.operation === "preparation"
      ? t("preparingSource", { percent: progress.percent })
      : t("analysisRunning", { percent: progress.percent });
  }

  // Keep user cancellation distinct from a native tracking failure so the diagnostic stays actionable.
  function isTrackingCancellation(error) {
    return state.cancelRequested || /tracking cancelled/i.test(String(error && error.message ? error.message : error));
  }

  // Stop the active native point-tracking worker between decoded frames without keeping a partial trajectory.
  async function cancelAnalysis(rootNode) {
    if (state.operation !== "analysis" || state.cancelRequested) {
      return;
    }
    state.cancelRequested = true;
    addLog("Tracking cancellation requested.");
    render(rootNode);
    if (!state.analysisTaskId) {
      return;
    }
    try {
      await root.PMT_NATIVE.cancelTracking(state.analysisTaskId);
    } catch (error) {
      addLog("Tracking cancellation request failed: " + (error && error.message ? error.message : String(error)));
    }
  }

  // Stop source preparation at the next safe boundary and cancel its native cache worker when it has started.
  async function cancelPreparation(rootNode) {
    if (state.operation !== "preparation" || state.cancelRequested) {
      return;
    }
    state.cancelRequested = true;
    addLog("Preparation cancellation requested.");
    render(rootNode);
    if (!state.analysisTaskId) {
      return;
    }
    try {
      await root.PMT_NATIVE.cancelTracking(state.analysisTaskId);
    } catch (error) {
      addLog("Preparation cancellation request failed: " + (error && error.message ? error.message : String(error)));
    }
  }

  // Drain native progress batches until the worker returns its final trajectory or a useful failure message.
  async function collectLiveTracking(rootNode, taskId) {
    while (true) {
      if (state.cancelRequested) {
        throw new Error("Tracking cancelled.");
      }
      const progress = await root.PMT_NATIVE.pollTracking(taskId, state.analysisSampleIndex);
      const newSamples = Array.prototype.slice.call(progress.samples || []);
      if (newSamples.length) {
        const cachedSamples = newSamples.map((sample) => {
          const cache = state.nativePreview && state.nativePreview.cache;
          const entry = cache && cache[String(sample.previewFileName || "")];
          return entry ? Object.assign({}, sample, { previewUrl: entry.url }) : sample;
        });
        state.liveSamples = state.liveSamples.concat(cachedSamples);
        state.analysisSampleIndex = Number(progress.nextIndex || state.liveSamples.length);
        updateVideoPreview(rootNode);
        updateOperationProgress(rootNode);
      }
      if (progress.done) {
        if (progress.cancelled) {
          throw new Error("Tracking cancelled.");
        }
        if (progress.error) {
          throw new Error(String(progress.error));
        }
        return state.liveSamples.slice();
      }
      await waitForTrackingProgress();
    }
  }

  // Run Lucas-Kanade in a background native worker while the source video and its overlay stay interactive.
  async function analyzeTracking(rootNode) {
    if (isMaskMode()) return analyzeMaskTracking(rootNode);
    state.busy = true;
    state.operation = "analysis";
    state.tracking = null;
    state.liveSamples = [];
    state.analysisSampleIndex = 0;
    // The pre-analysis cache is also the reverse-tracking source, so do not discard it here.
    state.correction = null;
    addLog("OpenCV analysis in progress…");
    render(rootNode);
    try {
      const video = rootNode.querySelector("#pmt-preview-video");
      if (video && typeof video.play === "function") {
        // Ignore autoplay-policy failures; controls still let the user start the muted preview manually.
        Promise.resolve(video.play()).catch(() => {});
      }
      await waitForPanelPaint();
      if (state.cancelRequested) {
        throw new Error("Tracking cancelled.");
      }
      const mediaRange = getTrackingMediaRange();
      // Use the inspected media rate to turn incoming samples into a lightweight, monotonic percentage.
      state.analysisTotalFrames = Math.max(1, Math.ceil((mediaRange.endSeconds - mediaRange.startSeconds) * Number(state.media && state.media.framesPerSecond || 0)) + 1);
      let samples;
      if (isTwoPointMode()) {
        const previewFolder = state.nativePreview && state.nativePreview.folder && state.nativePreview.folder.nativePath;
        const referenceSeconds = Math.min(mediaRange.endSeconds, Math.max(mediaRange.startSeconds, Number(state.referenceSeconds) || mediaRange.startSeconds));
        const tracks = [];
        // Track each reference with the existing native worker in both directions from the same frame.
        for (const point of state.referenceCorners) {
          let before = [];
          state.liveSamples = [];
          state.analysisSampleIndex = 0;
          if (state.cancelRequested) throw new Error("Tracking cancelled.");
          if (referenceSeconds > mediaRange.startSeconds + 0.000001) {
            state.analysisTaskId = await root.PMT_NATIVE.startTrackingReverse(state.source.mediaPath, point, mediaRange.startSeconds, referenceSeconds, state.searchRadius, previewFolder);
            before = await collectLiveTracking(rootNode, state.analysisTaskId);
            state.analysisTaskId = "";
          }
          if (state.cancelRequested) throw new Error("Tracking cancelled.");
          state.liveSamples = [];
          state.analysisSampleIndex = 0;
          state.analysisTaskId = await root.PMT_NATIVE.startTracking(state.source.mediaPath, point, referenceSeconds, mediaRange.endSeconds, state.searchRadius, previewFolder);
          if (state.cancelRequested) {
            await root.PMT_NATIVE.cancelTracking(state.analysisTaskId);
            throw new Error("Tracking cancelled.");
          }
          const after = await collectLiveTracking(rootNode, state.analysisTaskId);
          state.analysisTaskId = "";
          tracks.push(before.concat(after.filter((sample) => !before.length || Number(sample.seconds) > Number(before[before.length - 1].seconds) + 0.000001)));
        }
        samples = root.PMT_TRAJECTORY.combinePointTracks(tracks[0], tracks[1]);
        addLog("Two-point tracking: " + samples.length + " frames.");
      } else if (isSurfaceMode()) {
        const previewFolder = state.nativePreview && state.nativePreview.folder && state.nativePreview.folder.nativePath;
        const referenceSeconds = Math.min(mediaRange.endSeconds, Math.max(mediaRange.startSeconds, Number(state.referenceSeconds) || mediaRange.startSeconds));
        let beforeSamples = [];
        if (referenceSeconds > mediaRange.startSeconds + 0.000001) {
          state.analysisTaskId = await root.PMT_NATIVE.startSurfaceTrackingReverse(state.source.mediaPath, state.referenceCorners, mediaRange.startSeconds, referenceSeconds, state.searchRadius, state.surfaceFeatureCount, previewFolder);
          beforeSamples = await collectLiveTracking(rootNode, state.analysisTaskId);
          state.analysisTaskId = "";
        }
        state.liveSamples = [];
        state.analysisSampleIndex = 0;
        // Track from the same selected reference frame to Out after the inverse pass has filled the In side.
        state.analysisTaskId = await root.PMT_NATIVE.startSurfaceTracking(state.source.mediaPath, state.referenceCorners, referenceSeconds, mediaRange.endSeconds, state.searchRadius, state.surfaceFeatureCount, previewFolder);
        if (state.cancelRequested) {
          await root.PMT_NATIVE.cancelTracking(state.analysisTaskId);
          throw new Error("Tracking cancelled.");
        }
        const afterSamples = await collectLiveTracking(rootNode, state.analysisTaskId);
        state.analysisTaskId = "";
        samples = beforeSamples.concat(afterSamples.filter((sample) => !beforeSamples.length || Number(sample.seconds) > Number(beforeSamples[beforeSamples.length - 1].seconds) + 0.000001));
        addLog("Surface reference: " + referenceSeconds.toFixed(3) + " s · backwards " + beforeSamples.length + " frames · forwards " + afterSamples.length + " frames.");
      } else {
        const previewFolder = state.nativePreview && state.nativePreview.folder && state.nativePreview.folder.nativePath;
        const referenceSeconds = Math.min(mediaRange.endSeconds, Math.max(mediaRange.startSeconds, Number(state.referenceSeconds) || mediaRange.startSeconds));
        let beforeSamples = [];
        if (referenceSeconds > mediaRange.startSeconds + 0.000001) {
          // The cache has already been decoded in chronological order, allowing optical flow to follow the chosen point back to In.
          state.analysisTaskId = await root.PMT_NATIVE.startTrackingReverse(state.source.mediaPath, state.referencePoint, mediaRange.startSeconds, referenceSeconds, state.searchRadius, previewFolder);
          beforeSamples = await collectLiveTracking(rootNode, state.analysisTaskId);
          state.analysisTaskId = "";
        }
        state.liveSamples = [];
        state.analysisSampleIndex = 0;
        state.analysisTaskId = await root.PMT_NATIVE.startTracking(state.source.mediaPath, state.referencePoint, referenceSeconds, mediaRange.endSeconds, state.searchRadius, previewFolder);
        if (state.cancelRequested) {
          await root.PMT_NATIVE.cancelTracking(state.analysisTaskId);
          throw new Error("Tracking cancelled.");
        }
        const afterSamples = await collectLiveTracking(rootNode, state.analysisTaskId);
        state.analysisTaskId = "";
        // Both workers include the reference frame; preserve a single chronological copy for Premiere keyframes.
        samples = beforeSamples.concat(afterSamples.filter((sample) => !beforeSamples.length || Number(sample.seconds) > Number(beforeSamples[beforeSamples.length - 1].seconds) + 0.000001));
        addLog("Tracking reference: " + referenceSeconds.toFixed(3) + " s · backwards " + beforeSamples.length + " frames · forwards " + afterSamples.length + " frames.");
      }
      state.tracking = samples;
      const invalidCount = root.PMT_TRAJECTORY.findUncertainSamples(state.tracking, state.confidenceThreshold).length;
      addLog("OpenCV " + (isSurfaceMode() ? "surface tracking" : "tracking") + ": " + state.tracking.length + " frames from " + mediaRange.startSeconds.toFixed(3) + " s to " + mediaRange.endSeconds.toFixed(3) + " s.");
      addLog("Tracking settings: search ±" + state.searchRadius + " px · confidence alert below " + Math.round(state.confidenceThreshold * 100) + "%.");
      addLog("Uncertain frames: " + invalidCount + ".");
      try {
        await buildTrackingPreview(rootNode);
      } catch (previewError) {
        clearTrackingPreview();
        addLog("Preview unavailable: " + (previewError && previewError.message ? previewError.message : String(previewError)));
      }
    } catch (error) {
      state.tracking = null;
      state.analysisTaskId = "";
      addLog(isTrackingCancellation(error) ? "Tracking cancelled by user." : "Tracking error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      state.operation = "";
      state.cancelRequested = false;
      refreshAfterHostWork(rootNode, false);
    }
  }

  // Export the masked sequence at its own frame rate and analyse it without changing timeline tracks.
  async function analyzeMaskTracking(rootNode) {
    if (!MASK_TRACKING_ENABLED) return;
    state.busy = true;
    state.operation = "analysis";
    state.tracking = null;
    state.liveSamples = [];
    state.analysisSampleIndex = 0;
    state.cancelRequested = false;
    clearTrackingPreview();
    render(rootNode);
    try {
      await waitForPanelPaint();
      const range = getSourceTimelineRange();
      const frameSeconds = Number(state.range.timebase) / 254016000000;
      if (!range || !(frameSeconds > 0)) throw new Error("La plage ou la cadence de la séquence est invalide.");
      state.analysisTotalFrames = Math.ceil((range.sequenceEnd - range.sequenceStart) / frameSeconds - 1e-7);
      addLog("Exporting masked sequence frames. Keep the source mask visible and other video tracks hidden.");
      const exported = await root.PMT_PREMIERE.exportMaskFrames(range.sequenceStart, range.sequenceEnd, frameSeconds, (current) => {
        state.liveSamples.length = current;
        updateOperationProgress(rootNode);
      }, () => state.cancelRequested);
      state.liveSamples = [];
      state.analysisSampleIndex = 0;
      if (state.cancelRequested) throw new Error("Tracking cancelled.");
      state.analysisTaskId = await root.PMT_NATIVE.startMaskTracking(exported.folder, exported.count, exported.startSeconds, exported.frameSeconds);
      state.tracking = await collectLiveTracking(rootNode, state.analysisTaskId);
      state.analysisTaskId = "";
      addLog("Mask tracking complete: " + state.tracking.length + " sequence frames. Select a destination and apply.");
    } catch (error) {
      state.tracking = null;
      addLog(isTrackingCancellation(error) ? "Tracking cancelled by user." : "Mask tracking error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.analysisTaskId = "";
      state.busy = false;
      state.operation = "";
      state.cancelRequested = false;
      refreshAfterHostWork(rootNode, false);
    }
  }

  // Re-run only the unapproved surface or point samples on one side of a manually corrected review frame.
  async function retrackFromCorrection(rootNode, direction) {
    const correction = state.correction;
    const previousTracking = state.tracking ? state.tracking.slice() : [];
    if (!correction || !previousTracking.length) {
      return;
    }
    state.busy = true;
    state.operation = "analysis";
    state.liveSamples = [];
    state.analysisSampleIndex = 0;
    clearTrackingPreview();
    addLog("Re-tracking " + (direction === "before" ? "before" : "after") + " source frame " + correction.frame + ".");
    render(rootNode);
    try {
      await waitForPanelPaint();
      if (state.cancelRequested) {
        throw new Error("Tracking cancelled.");
      }
      const mediaRange = getTrackingMediaRange();
      const previewFolder = state.nativePreview && state.nativePreview.folder && state.nativePreview.folder.nativePath;
      const isSurfaceCorrection = isSurfaceMode() && Array.isArray(correction.corners);
      if (direction === "before") {
        if (Number(correction.seconds) <= Number(mediaRange.startSeconds)) throw new Error("The correction must be after the start of the tracking range.");
        state.analysisTaskId = isSurfaceCorrection
          ? await root.PMT_NATIVE.startSurfaceTrackingReverse(state.source.mediaPath, correction.corners, mediaRange.startSeconds, correction.seconds, state.searchRadius, state.surfaceFeatureCount, previewFolder)
          : await root.PMT_NATIVE.startTrackingReverse(state.source.mediaPath, correction.point, mediaRange.startSeconds, correction.seconds, state.searchRadius, previewFolder);
      } else {
        if (Number(correction.seconds) >= Number(mediaRange.endSeconds)) throw new Error("The correction must be before the end of the tracking range.");
        state.analysisTaskId = isSurfaceCorrection
          ? await root.PMT_NATIVE.startSurfaceTracking(state.source.mediaPath, correction.corners, correction.seconds, mediaRange.endSeconds, state.searchRadius, state.surfaceFeatureCount, previewFolder)
          : await root.PMT_NATIVE.startTracking(state.source.mediaPath, correction.point, correction.seconds, mediaRange.endSeconds, state.searchRadius, previewFolder);
      }
      if (state.cancelRequested) {
        await root.PMT_NATIVE.cancelTracking(state.analysisTaskId);
        throw new Error("Tracking cancelled.");
      }
      const replacement = await collectLiveTracking(rootNode, state.analysisTaskId);
      state.analysisTaskId = "";
      state.tracking = direction === "before" ? root.PMT_TRAJECTORY.replaceTrackingHead(previousTracking, replacement) : root.PMT_TRAJECTORY.replaceTrackingTail(previousTracking, replacement);
      const invalidCount = root.PMT_TRAJECTORY.findUncertainSamples(state.tracking, state.confidenceThreshold).length;
      addLog((isSurfaceCorrection ? "Surface correction" : "Correction") + " merged: " + replacement.length + " re-tracked frames from source frame " + correction.frame + ".");
      addLog("Uncertain frames: " + invalidCount + ".");
      try {
        await buildTrackingPreview(rootNode);
      } catch (previewError) {
        clearTrackingPreview();
        addLog("Preview unavailable: " + (previewError && previewError.message ? previewError.message : String(previewError)));
      }
    } catch (error) {
      state.analysisTaskId = "";
      addLog(isTrackingCancellation(error) ? "Correction tracking cancelled by user." : "Correction error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      state.operation = "";
      state.cancelRequested = false;
      refreshAfterHostWork(rootNode, false);
    }
  }

  // Convert native samples into Position or Corner Pin keyframes using their original tracking timing.
  async function applyTracking(rootNode) {
    state.busy = true;
    render(rootNode);
    try {
      const surfaceMode = isSurfaceMode();
      const destinationStatus = await root.PMT_PREMIERE.getDestinationSelectionStatus();
      if (!destinationStatus.sameSequence || !destinationStatus.targetCount) {
        addLog(t("selectDestination"));
        return;
      }
      // Anchor point trajectories to their first actual sample; surface trajectories retain their exact four-corner shape.
      // Apply the exact reviewed point trajectory; users can now rely on their visible corrections directly.
      const trajectoryForApply = state.tracking;
      const twoPointMode = isTwoPointMode();
      const options = { rotation: state.twoPointRotation, scale: state.twoPointScale, sourceFrame: state.media, sequenceCoordinates: isMaskMode() };
      const firstMask = isMaskMode() ? trajectoryForApply[0] : null;
      const keyframes = firstMask ? trajectoryForApply.map((sample) => ({ frame: sample.frame, seconds: sample.seconds, confidence: sample.confidence, referencePoint: { x: firstMask.x, y: firstMask.y }, dx: sample.x - firstMask.x, dy: sample.y - firstMask.y, rotation: options.rotation ? sample.rotation : 0, scale: options.scale ? sample.scale : 1 }))
        : twoPointMode ? root.PMT_TRAJECTORY.buildTwoPointKeyframes(trajectoryForApply, state.media, options)
        : surfaceMode ? root.PMT_TRAJECTORY.buildSurfaceKeyframes(trajectoryForApply) : root.PMT_TRAJECTORY.buildPositionKeyframes(trajectoryForApply);
      const results = twoPointMode || isMaskMode() ? await root.PMT_PREMIERE.applySurfaceMotionTracking(keyframes, options)
        : surfaceMode ? await root.PMT_PREMIERE.applySurfaceTracking(keyframes) : await root.PMT_PREMIERE.applyTracking(keyframes);
      addLog((surfaceMode ? "Surface perspective" : "Trajectory") + " applied to " + results.length + " selected clip(s). " + keyframes.length + " keyframes per clip.");
      results.forEach((result) => {
        if (twoPointMode || isMaskMode()) {
          addLog(result.clipName + ": " + result.keyframeCount + " Transform keys.");
          return;
        }
        if (surfaceMode) {
          addLog(result.clipName + ": " + result.keyframeCount + " Corner Pin keys · " + result.matchName + ".");
          return;
        }
        const scale = result.positionScale || { x: 1, y: 1 };
        const coordinateSpace = result.targetCoordinateSpace === "sequence" ? "Graphics Layer" : "media";
        addLog(result.clipName + ": " + result.keyframeCount + " keys · " + coordinateSpace + " · compensation " + Number(scale.x).toFixed(3) + " × " + Number(scale.y).toFixed(3) + " · " + result.initialPoint.x + ", " + result.initialPoint.y + " → " + result.finalPoint.x + ", " + result.finalPoint.y);
      });
    } catch (error) {
      addLog("Application error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      render(rootNode);
    }
  }

  // Apply inverse 2D Position keyframes to the captured source so the tracked point stays centred.
  async function applyReverseTracking(rootNode) {
    state.busy = true;
    render(rootNode);
    try {
      const keyframes = root.PMT_TRAJECTORY.buildReversePositionKeyframes(state.tracking);
      const result = await root.PMT_PREMIERE.applyReverseTracking(keyframes);
      addLog("Reverse tracking applied to " + result.clipName + " · " + result.keyframeCount + " keys.");
    } catch (error) {
      addLog("Reverse tracking error: " + (error && error.message ? error.message : String(error)));
    } finally {
      state.busy = false;
      render(rootNode);
    }
  }

  // Try both Premiere UXP clipboard generations because their availability varies by host runtime.
  async function writeClipboardText(text) {
    const clipboard = navigator.clipboard;
    const errors = [];
    if (!clipboard) {
      throw new Error("Clipboard API unavailable");
    }
    if (typeof clipboard.setContent === "function") {
      try {
        // Premiere's current UXP recipe documents setContent for manifest v5 plugins.
        await clipboard.setContent({ "text/plain": text });
        return;
      } catch (error) {
        errors.push(error);
      }
    }
    if (typeof clipboard.writeText === "function") {
      try {
        // Newer UXP runtimes expose the standards-compatible writeText method.
        await clipboard.writeText(text);
        return;
      } catch (error) {
        errors.push(error);
      }
    }
    const lastError = errors[errors.length - 1];
    throw lastError || new Error("No compatible copy method");
  }

  // Select the HTML diagnostic so Ctrl+C remains available without UXP's fragile native textarea control.
  function selectDiagnostics(rootNode) {
    const logArea = rootNode.querySelector("#pmt-log");
    if (logArea && root.document && typeof root.document.createRange === "function" && typeof root.getSelection === "function") {
      logArea.focus();
      const selection = root.getSelection();
      if (!selection) {
        return;
      }
      const range = root.document.createRange();
      range.selectNodeContents(logArea);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  // Copy the complete diagnostic and leave a usable manual fallback on clipboard permission errors.
  async function copyDiagnostics(rootNode) {
    const text = state.log.join("\n");
    try {
      await writeClipboardText(text);
      addLog("Diagnostics copied to the clipboard.");
    } catch (error) {
      addLog("Copy failed: " + (error && error.message ? error.message : String(error)));
      addLog("Diagnostics selected: press Ctrl+C. If needed, remove and add the plugin again in UXP Developer Tool.");
    }
    render(rootNode);
    if (state.log[state.log.length - 1].indexOf("Diagnostics selected") === 0) {
      selectDiagnostics(rootNode);
    }
  }

  // Bind mouse and keyboard activation to one custom button without a native UXP skin.
  function bindButton(rootNode, id, callback) {
    const element = rootNode.querySelector("#" + id);
    if (!element || element.getAttribute("data-disabled") === "true") {
      return;
    }
    element.addEventListener("click", callback);
    element.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        callback();
      }
    });
  }

  // Connect the freshly rendered controls to their Premiere diagnostics.
  function bindEvents(rootNode) {
    bindButton(rootNode, "pmt-open-product-page", () => openProductPage(rootNode));
    bindButton(rootNode, "pmt-show-release", () => openReleaseMessage(rootNode));
    bindButton(rootNode, "pmt-download-update", () => downloadUpdate(rootNode));
    bindButton(rootNode, "pmt-toggle-language", () => {
      state.language = state.language === "en" ? "fr" : "en";
      render(rootNode);
    });
    bindButton(rootNode, "pmt-capture-source", () => state.operation === "preparation" ? cancelPreparation(rootNode) : captureAndPrepare(rootNode));
    bindButton(rootNode, "pmt-mask-quick-start", () => trackSelectedMask(rootNode));
    bindButton(rootNode, "pmt-mask-cancel", () => cancelAnalysis(rootNode));
    bindButton(rootNode, "pmt-choose-source-media", () => chooseSourceMedia(rootNode));
    bindButton(rootNode, "pmt-mode-point", () => {
      if (state.trackingMode === "point") return;
      const hadTracking = Boolean(state.tracking);
      state.trackingMode = "point";
      state.tracking = null;
      if (hadTracking) clearTrackingPreview();
      addLog("Tracking mode: point.");
      render(rootNode);
    });
    bindButton(rootNode, "pmt-mode-two-point", () => {
      if (state.trackingMode === "two-point") return;
      const hadTracking = Boolean(state.tracking);
      state.trackingMode = "two-point";
      state.referenceCorners = [];
      state.tracking = null;
      if (hadTracking) clearTrackingPreview();
      addLog("Tracking mode: two points. Select two points before Analyze.");
      render(rootNode);
    });
    bindButton(rootNode, "pmt-two-rotation", () => { state.twoPointRotation = !state.twoPointRotation; render(rootNode); });
    bindButton(rootNode, "pmt-two-scale", () => { state.twoPointScale = !state.twoPointScale; render(rootNode); });
    bindButton(rootNode, "pmt-mode-surface", () => {
      if (state.trackingMode === "surface") return;
      const hadTracking = Boolean(state.tracking);
      state.trackingMode = "surface";
      state.referenceCorners = [];
      state.tracking = null;
      if (hadTracking) clearTrackingPreview();
      addLog("Tracking mode: surface. Select 4 corners before Analyze.");
      render(rootNode);
    });
    bindButton(rootNode, "pmt-analyze", () => analyzeTracking(rootNode));
    bindButton(rootNode, "pmt-cancel-analysis", () => cancelAnalysis(rootNode));
    bindButton(rootNode, "pmt-play-preview", () => toggleTrackingPreview(rootNode));
    bindButton(rootNode, "pmt-skip-preview", () => skipTrackingPreview(rootNode));
    bindButton(rootNode, "pmt-toggle-preview-generation", () => togglePreviewGeneration(rootNode));
    bindButton(rootNode, "pmt-generate-long-preview", () => generateDeferredPreview(rootNode));
    bindButton(rootNode, "pmt-reset-surface", () => {
      state.referenceCorners = [];
      state.tracking = null;
      clearTrackingPreview();
      addLog("Reference selection reset. Capture and prepare again to choose a reference frame.");
      render(rootNode);
    });
    bindButton(rootNode, "pmt-next-uncertain", () => showNextUncertainPreview(rootNode));
    bindButton(rootNode, "pmt-retrack-from-here", () => retrackFromCorrection(rootNode));
    bindButton(rootNode, "pmt-retrack-before", () => retrackFromCorrection(rootNode, "before"));
    bindButton(rootNode, "pmt-apply-tracking", () => applyTracking(rootNode));
    bindButton(rootNode, "pmt-reverse-tracking", () => applyReverseTracking(rootNode));
    bindButton(rootNode, "pmt-copy-log", () => copyDiagnostics(rootNode));
    const preview = rootNode.querySelector("#pmt-preview");
    const previewSlider = rootNode.querySelector("#pmt-preview-slider");
    if (previewSlider && state.trackingPreview && !state.busy) {
      // Spectrum's native UXP slider gives direct scrubbing without the unreliable HTML range control.
      const scrubPreview = (event) => {
        const requestedIndex = Number(event.target.value);
        const isFinalValue = event.type === "change";
        if (!state.tracking && requestedIndex !== state.previewFrameIndex && (state.referencePoint || state.referenceCorners.length)) {
          // A reference belongs to one source frame only; require a fresh placement after the user selects another frame.
          state.referencePoint = null;
          state.referenceCorners = [];
          addLog("Reference selection cleared after changing the source frame.");
        }
        if (previewScrubTimer) clearTimeout(previewScrubTimer);
        // Coalesce Spectrum input events so a drag does not queue dozens of obsolete image swaps.
        previewScrubTimer = setTimeout(() => {
          previewScrubTimer = null;
          addLog("Preview slider applied index " + requestedIndex + ".");
          showTrackingPreviewFrame(rootNode, requestedIndex).then((painted) => {
            if (!painted) addLog("Preview slider did not paint index " + requestedIndex + ".");
          });
        }, isFinalValue ? 0 : 50);
      };
      previewSlider.addEventListener("input", scrubPreview);
      previewSlider.addEventListener("change", scrubPreview);
    }
    const searchRadiusSlider = rootNode.querySelector("#pmt-search-radius");
    if (searchRadiusSlider && !state.busy) {
      // Keep the search radius within the range independently validated by the native OpenCV addon.
      const updateSearchRadius = (event, shouldRender) => {
        state.searchRadius = Math.min(40, Math.max(5, Math.round(Number(event.target.value) || 10)));
        const label = rootNode.querySelector("#pmt-search-radius-label");
        if (label) label.textContent = t("searchArea", { value: state.searchRadius });
        updateSearchAreaSize(rootNode);
        if (shouldRender) render(rootNode);
      };
      searchRadiusSlider.addEventListener("input", (event) => updateSearchRadius(event, false));
      searchRadiusSlider.addEventListener("change", (event) => updateSearchRadius(event, true));
    }
    const surfaceFeatureCountSlider = rootNode.querySelector("#pmt-surface-feature-count");
    if (surfaceFeatureCountSlider && !state.busy) {
      // Let Surface mode retain more texture points on long or detailed 4K shots.
      const updateSurfaceFeatureCount = (event, shouldRender) => {
        state.surfaceFeatureCount = Math.min(400, Math.max(80, Math.round((Number(event.target.value) || 240) / 20) * 20));
        const label = rootNode.querySelector("#pmt-surface-feature-count-label");
        if (label) label.textContent = t("surfaceDetail", { value: state.surfaceFeatureCount });
        if (shouldRender) render(rootNode);
      };
      surfaceFeatureCountSlider.addEventListener("input", (event) => updateSurfaceFeatureCount(event, false));
      surfaceFeatureCountSlider.addEventListener("change", (event) => updateSurfaceFeatureCount(event, true));
    }
    const confidenceSlider = rootNode.querySelector("#pmt-confidence-threshold");
    if (confidenceSlider && !state.busy) {
      // Recompute only the review classification; native tracking samples remain unchanged.
      const updateConfidenceThreshold = (event, shouldRender) => {
        state.confidenceThreshold = Math.min(1, Math.max(0.1, Number(event.target.value) || 0.65));
        const label = rootNode.querySelector("#pmt-confidence-threshold-label");
        if (label) label.textContent = t("confidenceThreshold", { value: Math.round(state.confidenceThreshold * 100) });
        if (shouldRender) render(rootNode);
      };
      confidenceSlider.addEventListener("input", (event) => updateConfidenceThreshold(event, false));
      confidenceSlider.addEventListener("change", (event) => updateConfidenceThreshold(event, true));
    }
    Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-uncertain-marker"), (marker) => {
      const showMarker = () => showTrackingPreviewFrame(rootNode, Number(marker.getAttribute("data-preview-index")));
      marker.addEventListener("click", showMarker);
      marker.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          showMarker();
        }
      });
    });
    Array.prototype.forEach.call(rootNode.querySelectorAll(".pmt-surface-corner-editable"), (cornerElement) => {
      const cornerIndex = Number(cornerElement.getAttribute("data-surface-corner"));
      cornerElement.addEventListener("mousedown", (event) => beginSurfaceCornerDrag(rootNode, cornerIndex, event));
      cornerElement.addEventListener("keydown", (event) => nudgeSurfaceCorner(rootNode, cornerIndex, event));
    });
    if (preview && state.trackingPreview && state.tracking && !state.busy && !hasMultiplePoints()) {
      preview.addEventListener("click", (event) => chooseCorrectionPoint(rootNode, event));
    } else if (preview && !state.tracking && hasInitialPreview() && !state.busy) {
      preview.addEventListener("click", (event) => {
        // Accept the cache's double-buffer image as well as the legacy still and video preview surfaces.
        const targetClass = String(event.target && event.target.className || "");
        if (!event.target || targetClass.indexOf("pmt-preview-image") >= 0 || targetClass.indexOf("pmt-preview-buffer") >= 0 || event.target.id === "pmt-preview-video") {
          chooseReferencePoint(rootNode, event);
        }
      });
    }
  }

  // Mount the panel once and let later actions update the same root node.
  function mount(rootNode) {
    const nativeInitialization = root.PMT_NATIVE.initialize();
    releaseMessageVisible = shouldShowReleaseMessage();
    render(rootNode);
    startUpdateCheck(rootNode);
    nativeInitialization.then((nativeStatus) => {
      if (nativeStatus.available) {
        addLog("Native engine loaded: " + nativeStatus.version + " · self-test " + nativeStatus.selfTest + ".");
        addLog("Native exports: " + nativeStatus.exportNames.join(", ") + ".");
      } else {
        addLog("Native engine unavailable: " + (nativeStatus.error || "unknown reason") + ".");
      }
      render(rootNode);
    });
  }

  root.PMT_UI = { mount };
}(window));
