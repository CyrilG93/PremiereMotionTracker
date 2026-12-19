(function (root) {
  "use strict";

  const handles = {
    source: null
  };
  let trackingPreviewExportContext = null;

  // Load Premiere's UXP module only inside the host application.
  function getPremiere() {
    try {
      return require("premierepro");
    } catch (error) {
      return null;
    }
  }

  // Read an optional asynchronous Premiere method without crashing the whole diagnostic.
  async function readMethod(target, methodName, fallback) {
    try {
      if (target && typeof target[methodName] === "function") {
        const value = await target[methodName]();
        return value === undefined || value === null ? fallback : value;
      }
    } catch (error) {
      return fallback;
    }
    return fallback;
  }

  // Convert Premiere TickTime proxies to plain values that can be stored in a session.
  function describeTime(time) {
    if (!time) {
      return { ticks: "0", seconds: 0 };
    }
    let ticks = "0";
    let seconds = 0;
    try {
      ticks = String(time.ticks === undefined ? "0" : time.ticks);
    } catch (error) {
      ticks = "0";
    }
    try {
      seconds = Number(time.seconds || 0);
    } catch (error) {
      seconds = 0;
    }
    return { ticks, seconds };
  }

  // Execute Premiere actions under the project edit lock and create each action inside the transaction.
  function executeActions(project, actionFactories, undoName) {
    if (!project || !Array.isArray(actionFactories) || !actionFactories.length) {
      throw new Error("Aucune action Premiere à exécuter.");
    }
    const runTransaction = () => project.executeTransaction((compoundAction) => {
      actionFactories.forEach((factory) => compoundAction.addAction(factory()));
    }, undoName);
    if (typeof project.lockedAccess === "function") {
      let result = null;
      project.lockedAccess(() => {
        result = runTransaction();
      });
      return result;
    }
    return runTransaction();
  }

  // Let Premiere attach a newly added effect before its parameters are edited.
  function waitForHostPaint() {
    return new Promise((resolve) => setTimeout(resolve, 50));
  }

  // Fold Latin accents and spacing without discarding Japanese, Korean or other scripts.
  function normalizeLabel(value) {
    return String(value || "").toLowerCase().normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/[\s.'’_():-]/g, "");
  }

  // Exact aliases keep Scale Width, Uniform Scale and Anchor Point out of Position/Scale.
  const controlNames = new Map();
  const localizedControls = {
    motion: "Motion|Mouvement|Trajectoire|Movimiento|Movimento|Bewegung|Движение|Ruch|モーション|运动|運動|動態|모션",
    anchor: "Anchor Point|Point d’ancrage|Punto de anclaje|Punto di ancoraggio|Ponto de ancoragem|Ankerpunkt|Опорная точка|Точка привязки|Punkt kontrolny|アンカーポイント|锚点|錨點|기준점|고정점",
    position: "Position|Posición|Posizione|Posição|Положение|Позиция|Pozycja|位置|위치",
    scale: "Scale|Échelle|Escala|Scala|Ridimensiona|Skalierung|Skalieren|Масштаб|Skala|スケール|缩放|縮放|比例|비율 조정|크기 조절",
    height: "Scale Height|Échelle hauteur|Hauteur d’échelle|Hauteur de l’échelle|Altura de escala|Escala de altura|Altezza scala|Scala altezza|Skalierung Höhe|Höhe skalieren|Масштаб по высоте|スケールの高さ|スケール高さ|缩放高度|縮放高度|높이 비율 조정",
    width: "Scale Width|Échelle largeur|Largeur d’échelle|Largeur de l’échelle|Anchura de escala|Ancho de escala|Largura de escala|Skalierung Breite|スケールの幅|缩放宽度",
    skew: "Skew|Sesgar|Inclinaison|Neigung",
    axis: "Skew Axis|Sesgar el eje|Axe d’inclinaison",
    rotation: "Rotation|Rotate|Rotación|Rotazione|Rotação|Drehung|Поворот|Вращение|Obrót|回転|旋转|旋轉|회전"
  };
  for (const role of Object.keys(localizedControls)) {
    for (const name of localizedControls[role].split("|")) controlNames.set(normalizeLabel(name), role);
  }

  // Match the intrinsic component, never effects such as Motion Blur or Vector Motion.
  async function isIntrinsicMotion(component) {
    const id = normalizeLabel(await readMethod(component, "getMatchName", ""));
    if (["aeadbemotion", "adbemotion", "premieremotion", "motion"].includes(id)) return true;
    return controlNames.get(normalizeLabel(await readMethod(component, "getDisplayName", ""))) === "motion";
  }

  // Read the point stored inside a Premiere Keyframe or PointF-shaped value.
  function readPointValue(value) {
    let current = value;
    let depth = 0;
    while (current && typeof current === "object" && depth < 4) {
      let nestedValue;
      try {
        // Premiere proxy properties are not always reported as own JavaScript properties.
        nestedValue = current.value;
      } catch (error) {
        break;
      }
      if (nestedValue === undefined || nestedValue === current) {
        break;
      }
      current = nestedValue;
      depth += 1;
    }
    if (Array.isArray(current) && current.length >= 2) {
      return { x: Number(current[0]), y: Number(current[1]) };
    }
    if (current && Number.isFinite(Number(current.x)) && Number.isFinite(Number(current.y))) {
      return { x: Number(current.x), y: Number(current.y) };
    }
    return null;
  }

  // Read a scalar or two-axis percentage returned by Premiere's Motion Scale parameter.
  function readScaleValue(value) {
    let current = value;
    let depth = 0;
    while (current && typeof current === "object" && depth < 4) {
      let nestedValue;
      try {
        nestedValue = current.value;
      } catch (error) {
        break;
      }
      if (nestedValue === undefined || nestedValue === current) {
        break;
      }
      current = nestedValue;
      depth += 1;
    }
    if (Array.isArray(current) && current.length >= 2) {
      return { x: Number(current[0]), y: Number(current[1]) };
    }
    if (current && Number.isFinite(Number(current.x)) && Number.isFinite(Number(current.y))) {
      return { x: Number(current.x), y: Number(current.y) };
    }
    const scalar = Number(current);
    return Number.isFinite(scalar) ? { x: scalar, y: scalar } : null;
  }

  // Create a TickTime at the original tracked offset so a short destination never stretches the trajectory.
  function createTimeAtTrackedOffset(app, inPoint, offsetSeconds) {
    const startSeconds = Number(describeTime(inPoint).seconds);
    const safeOffset = Math.max(0, Number(offsetSeconds) || 0);
    if (app && app.TickTime && typeof app.TickTime.createWithSeconds === "function" && Number.isFinite(startSeconds)) {
      return app.TickTime.createWithSeconds(startSeconds + safeOffset);
    }
    if (safeOffset === 0) {
      return inPoint;
    }
    throw new Error("Premiere n’expose pas TickTime.createWithSeconds(), nécessaire pour écrire chaque image clé.");
  }

  // Retain keys that fit in the selected target without changing the cadence of the tracked motion.
  function getKeyframesForTarget(itemInPoint, itemOutPoint, keyframes, preserveSourceTime) {
    if (!root.PMT_TRAJECTORY || typeof root.PMT_TRAJECTORY.fitKeyframesToClipDuration !== "function") {
      throw new Error("Le convertisseur de timing de trajectoire est indisponible.");
    }
    const duration = Number(describeTime(itemOutPoint).seconds) - Number(describeTime(itemInPoint).seconds);
    // Source samples are media timestamps; keep their offset from the source clip's In point.
    const origin = preserveSourceTime ? Number(describeTime(itemInPoint).seconds) : undefined;
    const fitted = root.PMT_TRAJECTORY.fitKeyframesToClipDuration(keyframes, duration, origin);
    if (fitted.length < 2) {
      throw new Error("Le clip cible est trop court pour recevoir au moins deux images clés de tracking sans modifier sa vitesse.");
    }
    return fitted;
  }

  // Convert normalized tracker motion into the Position unit used by the inserted Transform effect.
  function getPositionScale(context, normalized, targetFrame, motionScale) {
    if (normalized) {
      if (!root.PMT_TRAJECTORY || typeof root.PMT_TRAJECTORY.computeTargetPositionScale !== "function") {
        throw new Error("Le convertisseur de coordonnées de trajectoire est indisponible.");
      }
      return root.PMT_TRAJECTORY.computeTargetPositionScale(context.frameSize, targetFrame, motionScale);
    }
    const width = Number(context.frameSize && context.frameSize.width);
    const height = Number(context.frameSize && context.frameSize.height);
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new Error("Premiere n’a pas renvoyé la taille de séquence nécessaire aux clés Position.");
    }
    return { x: width, y: height };
  }

  // Read target dimensions; adjustment layers and Graphics Layers use the sequence canvas.
  async function getTargetMediaFrame(context, item) {
    const isAdjustmentLayer = await readMethod(item, "isAdjustmentLayer", false);
    let mediaPath = "";
    if (!isAdjustmentLayer) {
      try {
        const projectItem = await item.getProjectItem();
        const clipProjectItem = context.app && context.app.ClipProjectItem && typeof context.app.ClipProjectItem.cast === "function"
          ? context.app.ClipProjectItem.cast(projectItem)
          : projectItem;
        mediaPath = await readMethod(clipProjectItem, "getMediaFilePath", "");
      } catch (error) {
        // Graphics Layers can expose a project item but no readable media proxy.
      }
    }
    if (isAdjustmentLayer || !mediaPath) {
      const width = Number(context.frameSize && context.frameSize.width);
      const height = Number(context.frameSize && context.frameSize.height);
      if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
        throw new Error("La taille de séquence nécessaire au calque cible est indisponible.");
      }
      return { width, height, coordinateSpace: "sequence" };
    }
    if (!root.PMT_NATIVE || typeof root.PMT_NATIVE.inspectMedia !== "function") {
      throw new Error("Le moteur OpenCV est requis pour mesurer le média cible.");
    }
    const inspection = await root.PMT_NATIVE.inspectMedia(mediaPath);
    const width = Number(inspection && inspection.width);
    const height = Number(inspection && inspection.height);
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new Error("Le média cible ne fournit pas de dimensions exploitables.");
    }
    return { width, height, coordinateSpace: "media" };
  }

  // Read the intrinsic Motion Scale so a manually resized target keeps the correct sequence amplitude.
  async function getTargetMotionScale(item, time) {
    const chain = await item.getComponentChain();
    const componentCount = chain && typeof chain.getComponentCount === "function" ? chain.getComponentCount() : 0;
    for (let componentIndex = 0; componentIndex < componentCount; componentIndex += 1) {
      const component = chain.getComponentAtIndex(componentIndex);
      if (!await isIntrinsicMotion(component)) continue;
      const paramCount = component && typeof component.getParamCount === "function" ? component.getParamCount() : 0;
      for (let paramIndex = 0; paramIndex < paramCount; paramIndex += 1) {
        const param = component.getParam(paramIndex);
        const role = controlNames.get(normalizeLabel(param && param.displayName));
        if (role !== "scale" && role !== "height") continue;
        const value = await readMotionParamValue(param, time);
        const scale = readScaleValue(value);
        if (scale && scale.x > 0 && scale.y > 0) {
          return scale;
        }
      }
    }
    // Premiere's intrinsic Motion defaults to 100 percent when no readable Scale parameter is exposed.
    return { x: 100, y: 100 };
  }

  // Convert Premiere PointF values, which may be normalized by UXP, into the pixels of their owning frame.
  function getHostPointPixels(point, frame) {
    const width = Number(frame && frame.width);
    const height = Number(frame && frame.height);
    if (!point || !Number.isFinite(Number(point.x)) || !Number.isFinite(Number(point.y)) || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new Error("Premiere n’a pas renvoyé un point Motion exploitable.");
    }
    const x = Number(point.x);
    const y = Number(point.y);
    // UXP exposes intrinsic Motion PointF values as 0..1 while Effect Controls displays their pixel equivalent.
    if (Math.abs(x) <= 1.5 && Math.abs(y) <= 1.5) {
      return { x: x * width, y: y * height };
    }
    return { x, y };
  }

  // Read a Motion parameter at the current keyframe time, with its start value as a host-compatible fallback.
  async function readMotionParamValue(param, time) {
    try {
      if (param && typeof param.getValueAtTime === "function") {
        const atTime = await param.getValueAtTime(time);
        if (atTime !== undefined && atTime !== null) {
          return atTime;
        }
      }
    } catch (error) {
      // Some intrinsic Motion proxies only expose their start value on the current host build.
    }
    try {
      return param && typeof param.getStartValue === "function" ? await param.getStartValue() : null;
    } catch (error) {
      return null;
    }
  }

  // Read the target's intrinsic Motion so a Corner Pin value can be converted back from sequence space.
  async function getTargetMotionGeometry(context, item, time, targetFrame) {
    const sequenceFrame = context.frameSize;
    const sequenceWidth = Number(sequenceFrame && sequenceFrame.width);
    const sequenceHeight = Number(sequenceFrame && sequenceFrame.height);
    const targetWidth = Number(targetFrame && targetFrame.width);
    const targetHeight = Number(targetFrame && targetFrame.height);
    if (!Number.isFinite(sequenceWidth) || sequenceWidth <= 0 || !Number.isFinite(sequenceHeight) || sequenceHeight <= 0
      || !Number.isFinite(targetWidth) || targetWidth <= 0 || !Number.isFinite(targetHeight) || targetHeight <= 0) {
      throw new Error("Les tailles de séquence et de média cible sont nécessaires à Corner Pin.");
    }
    const geometry = {
      // Defaults reproduce Premiere's unmodified intrinsic Motion values.
      position: { x: sequenceWidth / 2, y: sequenceHeight / 2 },
      anchor: { x: targetWidth / 2, y: targetHeight / 2 },
      scale: { x: 100, y: 100 },
      rotation: 0
    };
    const chain = await item.getComponentChain();
    const componentCount = chain && typeof chain.getComponentCount === "function" ? chain.getComponentCount() : 0;
    for (let componentIndex = 0; componentIndex < componentCount; componentIndex += 1) {
      const component = chain.getComponentAtIndex(componentIndex);
      if (!await isIntrinsicMotion(component)) continue;
      const paramCount = component && typeof component.getParamCount === "function" ? component.getParamCount() : 0;
      for (let paramIndex = 0; paramIndex < paramCount; paramIndex += 1) {
        const param = component.getParam(paramIndex);
        const role = controlNames.get(normalizeLabel(param && param.displayName));
        if (!["position", "anchor", "rotation", "height", "scale"].includes(role)) continue;
        const value = await readMotionParamValue(param, time);
        if (role === "position") {
          const point = readPointValue(value);
          if (point) {
            geometry.position = getHostPointPixels(point, sequenceFrame);
          }
        } else if (role === "anchor") {
          const point = readPointValue(value);
          if (point) {
            geometry.anchor = getHostPointPixels(point, targetFrame);
          }
        } else if (role === "scale" || role === "height") {
          const scale = readScaleValue(value);
          if (scale && scale.x > 0 && scale.y > 0) {
            geometry.scale = scale;
          }
        } else if (role === "rotation") {
          const rotation = readScalarValue(value);
          if (rotation !== null) geometry.rotation = rotation;
        }
      }
      break;
    }
    return geometry;
  }

  // Rotate pixel-space vectors using Premiere's clockwise-positive screen coordinates.
  function rotateMotionVector(vector, degrees) {
    const angle = Number(degrees || 0) * Math.PI / 180;
    return { x: vector.x * Math.cos(angle) - vector.y * Math.sin(angle), y: vector.x * Math.sin(angle) + vector.y * Math.cos(angle) };
  }

  // Convert Premiere's RectF frame size into safe export dimensions.
  function getPreviewDimensions(frameSize) {
    const sourceWidth = Number(frameSize && frameSize.width) || 1920;
    const sourceHeight = Number(frameSize && frameSize.height) || 1080;
    const scale = Math.min(1, 960 / sourceWidth, 540 / sourceHeight);
    return {
      width: Math.max(1, Math.round(sourceWidth * scale)),
      height: Math.max(1, Math.round(sourceHeight * scale))
    };
  }

  // Use compact sequence renders for the image-based tracking preview so cached frames remain lightweight.
  function getTrackingPreviewDimensions(frameSize) {
    const sourceWidth = Number(frameSize && frameSize.width) || 1920;
    const sourceHeight = Number(frameSize && frameSize.height) || 1080;
    const scale = Math.min(1, 640 / sourceWidth, 360 / sourceHeight);
    return {
      width: Math.max(1, Math.round(sourceWidth * scale)),
      height: Math.max(1, Math.round(sourceHeight * scale))
    };
  }

  // Extract a filename from either a native Windows path or a UXP directory entry name.
  function getPathName(value) {
    const parts = String(value || "").split(/[\\/]/);
    return parts[parts.length - 1];
  }

  // Wait for a native or Premiere export to flush into UXP's private temporary folder.
  async function resolveExportedFile(temporaryFolder, fileStem, extension, maxAttempts, shouldCancel) {
    const nativeFileSystem = require("fs");
    const expectedExtension = String(extension || "").toLowerCase();
    const expectedName = String(fileStem || "") + expectedExtension;
    const expectedNativePath = joinNativePath(temporaryFolder.nativePath, expectedName);
    let detectedNames = [];
    // Premiere queues PNG frame exports and can flush a later frame several seconds after reporting success.
    const attempts = Math.max(1, Number(maxAttempts) || 150);
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (typeof shouldCancel === "function" && shouldCancel()) {
        // Stop the short polling wait as soon as the panel requests preview cancellation.
        throw new Error("Preview generation skipped.");
      }
      try {
        // Probe the exact requested name first: scanning a growing temporary folder slows every later preview frame.
        if (typeof nativeFileSystem.stat === "function") {
          await nativeFileSystem.stat(expectedNativePath);
          const folderUrl = String(temporaryFolder.url || "plugin-temp:/").replace(/\/?$/, "/");
          return { url: folderUrl + expectedName, name: expectedName, nativePath: expectedNativePath };
        }
      } catch (error) {
        // Premiere may append a suffix on some hosts; preserve the existing directory-search fallback below.
      }
      const entries = await temporaryFolder.getEntries();
      const entryMatch = entries.find((entry) => entry.isFile && entry.name.toLowerCase().startsWith(fileStem.toLowerCase()) && entry.name.toLowerCase().endsWith(expectedExtension));
      if (entryMatch) {
        return { url: entryMatch.url, name: entryMatch.name, nativePath: entryMatch.nativePath };
      }
      try {
        // The path-based API sees newly flushed files earlier than Folder.getEntries on some hosts.
        const nativeNames = await nativeFileSystem.readdir(temporaryFolder.nativePath);
        detectedNames = nativeNames.map(getPathName);
        const nativeMatch = detectedNames.find((name) => name.toLowerCase().startsWith(fileStem.toLowerCase()) && name.toLowerCase().endsWith(expectedExtension));
        if (nativeMatch) {
          const folderUrl = String(temporaryFolder.url || "plugin-temp:/").replace(/\/?$/, "/");
          return { url: folderUrl + nativeMatch, name: nativeMatch, nativePath: joinNativePath(temporaryFolder.nativePath, nativeMatch) };
        }
      } catch (error) {
        // Folder.getEntries remains the fallback when path-based sandbox access is unavailable.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Keep the expected stem in the error so support logs can distinguish a delayed render from a wrong-file match.
    const detail = " Attendu : " + fileStem + expectedExtension + "." + (detectedNames.length ? " Fichiers détectés : " + detectedNames.slice(-8).join(", ") + "." : " Aucun fichier détecté.");
    throw new Error("Le fichier de prévisualisation reste introuvable après attente." + detail);
  }

  // Preserve the existing Premiere PNG export call while sharing its robust filesystem wait.
  function resolveExportedPreview(temporaryFolder, fileStem, shouldCancel) {
    return resolveExportedFile(temporaryFolder, fileStem, ".png", undefined, shouldCancel);
  }

  // Wait longer for a direct Premiere video render while still keeping the panel responsive.
  function resolveExportedPreviewVideo(temporaryFolder, fileStem) {
    return resolveExportedFile(temporaryFolder, fileStem, ".mp4", 1200);
  }

  // Join native file paths without assuming whether Premiere is running on macOS or Windows.
  function joinNativePath(folderPath, fileName) {
    const folder = String(folderPath || "");
    return folder + (/[\\/]$/.test(folder) ? "" : "/") + String(fileName || "");
  }

  // Convert a native path to a file URL without letting # or ? turn into a URL fragment/query.
  function createUxpFileUrl(nativePath) {
    const normalizedPath = String(nativePath || "").replace(/\\/g, "/");
    if (!normalizedPath) {
      throw new Error("Le média source ne fournit pas de chemin local.");
    }
    const encodedPath = encodeURI(normalizedPath).replace(/#/g, "%23").replace(/\?/g, "%3F");
    return normalizedPath.startsWith("/") ? "file:" + encodedPath : "file:/" + encodedPath;
  }

  // Build an explicit PointF because UXP constructors can ignore positional arguments.
  function createPoint(app, x, y) {
    try {
      const point = new app.PointF();
      point.x = Number(x);
      point.y = Number(y);
      return point;
    } catch (error) {
      return { x: Number(x), y: Number(y) };
    }
  }

  // Keep the original labels for error reports, including unnamed host parameters.
  function listControls(component) {
    const count = component && typeof component.getParamCount === "function" ? component.getParamCount() : 0;
    return Array.from({ length: count }, (_, index) => {
      const param = component.getParam(index);
      const name = String(param && param.displayName || "");
      const label = normalizeLabel(name);
      return { param, label, role: controlNames.get(label), name: name || ("Param " + index) };
    });
  }

  // Only infer indices on a newly inserted Geometry2 with the known 12-control signature.
  // A translated label that contradicts the layout takes precedence over any index guess.
  async function hasStandardTransformLayout(component, controls) {
    if (controls.length !== 12 || await readMethod(component, "getMatchName", "") !== "AE.ADBE Geometry2") return false;
    const expected = { anchor: 0, position: 1, scale: 3, height: 3, width: 4, skew: 5, axis: 6, rotation: 7 };
    if (controls.some(({ role }, i) => role && expected[role] !== i)) return false;
    try {
      for (const i of [0, 1]) {
        const point = readPointValue(await controls[i].param.getStartValue());
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
      }
      // The two switches distinguish this layout from lists of numeric sliders.
      for (const i of [2, 3, 4, 5, 6, 7, 8, 9]) {
        const value = await controls[i].param.getStartValue();
        const scalar = value && typeof value === "object" ? value.value : value;
        if (i === 2 || i === 9) {
          if (typeof scalar !== "boolean") return false;
          continue;
        }
        if (scalar !== ([3, 4, 8].includes(i) ? 100 : 0)) return false;
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  // Both point and surface tracking use the same resolver, even with reordered controls.
  async function findSurfaceMotionParams(component, options) {
    const controls = listControls(component);
    const params = { position: null, scale: null, rotation: null };
    const required = ["position"];
    if (!options || options.scale !== false) required.push("scale");
    if (!options || options.rotation !== false) required.push("rotation");
    for (const key of required) {
      const matches = controls.filter(({ role }) => role === key || (key === "scale" && role === "height"));
      if (matches.length === 1) params[key] = matches[0].param;
    }
    if (required.some((key) => !params[key]) && await hasStandardTransformLayout(component, controls)) {
      const indexes = { position: 1, scale: 3, rotation: 7 };
      for (const key of required) params[key] = controls[indexes[key]].param;
    }
    return { params, names: controls.map((control) => control.name) };
  }

  // Read a numeric Premiere property while accepting the value wrappers used by host proxies.
  function readScalarValue(value) {
    let current = value;
    let depth = 0;
    while (current && typeof current === "object" && depth < 4) {
      let nestedValue;
      try {
        nestedValue = current.value;
      } catch (error) {
        break;
      }
      if (nestedValue === undefined || nestedValue === current) {
        break;
      }
      current = nestedValue;
      depth += 1;
    }
    if (current == null || typeof current === "boolean" || current === "") return null;
    const scalar = Number(current);
    return Number.isFinite(scalar) ? scalar : null;
  }

  // Preserve whether Transform Scale is exposed as a scalar or a two-axis PointF value.
  function createScaledValue(app, originalValue, scale, multiplier) {
    const scaled = { x: Number(scale.x) * multiplier, y: Number(scale.y) * multiplier };
    return readPointValue(originalValue) ? createPoint(app, scaled.x, scaled.y) : scaled.x;
  }

  // Create Premiere's Transform effect using the runtime catalog and known match-name aliases.
  async function createTransformComponent(app) {
    const candidates = ["AE.ADBE Geometry2", "AE.ADBE Geometry", "AE.ADBE Transform"];
    try {
      const matchNames = await app.VideoFilterFactory.getMatchNames();
      const displayNames = await app.VideoFilterFactory.getDisplayNames();
      const catalogIndex = (displayNames || []).findIndex((name) => normalizeLabel(name) === "transform");
      if (catalogIndex >= 0 && matchNames[catalogIndex]) {
        candidates.push(matchNames[catalogIndex]);
      }
    } catch (error) {
      // Known aliases below remain available if Premiere's catalog cannot be read.
    }
    let lastError = null;
    for (const matchName of candidates.filter((value, index, list) => list.indexOf(value) === index)) {
      try {
        const component = await app.VideoFilterFactory.createComponent(matchName);
        if (component) return { component, matchName };
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error("Impossible de créer l’effet Transform : " + (lastError && lastError.message ? lastError.message : "effet introuvable"));
  }

  // Resolve Corner Pin from Premiere's live effect catalog instead of relying on a locale-specific display name.
  async function createCornerPinComponent(app) {
    const candidates = ["AE.ADBE Corner Pin", "AE.ADBE Corner Pin2"];
    try {
      const matchNames = await app.VideoFilterFactory.getMatchNames();
      const displayNames = await app.VideoFilterFactory.getDisplayNames();
      const catalogIndex = (matchNames || []).findIndex((name, index) => {
        const label = normalizeLabel(displayNames && displayNames[index]);
        return candidates.includes(name) || ["cornerpin", "epingledecoin", "quatrecoins"].includes(label);
      });
      if (catalogIndex >= 0 && matchNames[catalogIndex]) {
        candidates.push(matchNames[catalogIndex]);
      }
    } catch (error) {
      // The known match-name candidates below still allow hosts without a readable effect catalog.
    }
    let lastError = null;
    for (const matchName of candidates.filter((value, index, list) => list.indexOf(value) === index)) {
      try {
        const component = await app.VideoFilterFactory.createComponent(matchName);
        if (component) return { component, matchName };
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error("Impossible de créer l’effet Corner Pin : " + (lastError && lastError.message ? lastError.message : "effet introuvable"));
  }

  // Return the active project, sequence, and currently selected video items.
  async function getSelectionContext() {
    const app = getPremiere();
    if (!app) {
      throw new Error("L’API Premiere n’est disponible que dans le panneau UXP chargé par Premiere Pro.");
    }
    const project = await app.Project.getActiveProject();
    const sequence = project ? await project.getActiveSequence() : null;
    if (!sequence) {
      throw new Error("Ouvrez une séquence Premiere avant de continuer.");
    }
    const selection = await sequence.getSelection();
    const selectedItems = selection ? await selection.getTrackItems() : [];
    // Video clips expose the video-transition action while audio clips can also expose a component chain.
    const videoItems = (selectedItems || []).filter((item) => item && typeof item.createAddVideoTransitionAction === "function");
    if (!videoItems.length) {
      throw new Error("Sélectionnez un clip vidéo dans la timeline.");
    }
    const rawFrameSize = await readMethod(sequence, "getFrameSize", null);
    const frameSize = rawFrameSize ? { width: Number(rawFrameSize.width), height: Number(rawFrameSize.height) } : null;
    return { app, project, sequence, item: videoItems[0], videoItems, selectedCount: videoItems.length, frameSize };
  }

  // Convert the selected source item into durable metadata and retain its live proxy for this panel session.
  async function captureSelectedClip() {
    const context = await getSelectionContext();
    const item = context.item;
    const projectItem = await item.getProjectItem();
    const clipProjectItem = context.app.ClipProjectItem && typeof context.app.ClipProjectItem.cast === "function"
      ? context.app.ClipProjectItem.cast(projectItem)
      : projectItem;
    const name = await readMethod(item, "getName", projectItem && projectItem.name ? projectItem.name : "Clip vidéo");
    const directMediaPath = await readMethod(clipProjectItem, "getMediaFilePath", "");
    const proxyPath = await readMethod(clipProjectItem, "getProxyPath", "");
    const isOffline = Boolean(await readMethod(clipProjectItem, "isOffline", false));
    const isSequence = Boolean(await readMethod(clipProjectItem, "isSequence", false));
    const isMulticam = Boolean(await readMethod(clipProjectItem, "isMulticamClip", false));
    const isMerged = Boolean(await readMethod(clipProjectItem, "isMergedClip", false));
    const contentType = await readMethod(clipProjectItem, "getContentType", "");
    // Prefer the original file, but use an attached proxy when Premiere withholds a NAS source path.
    const mediaPath = directMediaPath || proxyPath;
    const start = describeTime(await readMethod(item, "getStartTime", null));
    const end = describeTime(await readMethod(item, "getEndTime", null));
    const inPoint = describeTime(await readMethod(item, "getInPoint", null));
    const outPoint = describeTime(await readMethod(item, "getOutPoint", null));
    const speed = Number(await readMethod(item, "getSpeed", 1));
    const reversed = Boolean(await readMethod(item, "isSpeedReversed", false));
    const trackIndex = Number(await readMethod(item, "getTrackIndex", -1));
    const projectItemId = projectItem && typeof projectItem.getId === "function" ? String(projectItem.getId()) : "";
    const sequenceId = String(context.sequence.guid || context.sequence.name || "");
    const descriptor = {
      id: [sequenceId, trackIndex, start.ticks, projectItemId].join(":"),
      projectItemId,
      name: String(name),
      mediaPath: String(mediaPath || ""),
      mediaPathOrigin: directMediaPath ? "original" : (proxyPath ? "proxy" : "none"),
      sourceDiagnostics: {
        isOffline,
        isSequence,
        isMulticam,
        isMerged,
        hasProxy: Boolean(proxyPath),
        contentType: String(contentType || "")
      },
      sequenceId,
      trackIndex,
      start,
      end,
      inPoint,
      outPoint,
      speed,
      reversed,
      selectedCount: context.selectedCount
    };
    handles.source = { app: context.app, project: context.project, sequence: context.sequence, item, descriptor };
    // A new source must not reuse the previous sequence's temporary folder or export dimensions.
    trackingPreviewExportContext = null;
    return descriptor;
  }

  // Let the user explicitly select the actual source file when Premiere cannot expose a NAS or composite clip path.
  async function chooseSourceMediaFile() {
    if (!handles.source || !handles.source.descriptor) {
      throw new Error("Capture a source clip before choosing its media file.");
    }
    const storage = require("uxp").storage.localFileSystem;
    const entry = await storage.getFileForOpening();
    if (!entry) {
      return null;
    }
    if (!entry.nativePath) {
      throw new Error("The selected media file does not provide a local path.");
    }
    handles.source.descriptor.mediaPath = String(entry.nativePath);
    handles.source.descriptor.mediaPathOrigin = "manual";
    return { mediaPath: handles.source.descriptor.mediaPath, fileName: String(entry.name || "selected media") };
  }

  // Expose the original file URL directly so the panel can avoid re-encoding a temporary preview movie.
  async function getSourcePreviewVideo() {
    if (!handles.source || !handles.source.descriptor) {
      throw new Error("Capture a source clip before opening its preview video.");
    }
    const descriptor = handles.source.descriptor;
    if (!descriptor.mediaPath) {
      throw new Error("Premiere did not expose a local source media path.");
    }
    return {
      url: createUxpFileUrl(descriptor.mediaPath),
      fileName: getPathName(descriptor.mediaPath),
      origin: String(descriptor.mediaPathOrigin || "unknown")
    };
  }

  // Read the active sequence range so the tracker can later intersect it with the source clip.
  async function getActiveRange() {
    const app = getPremiere();
    if (!app) {
      throw new Error("L’API Premiere n’est pas disponible.");
    }
    const project = await app.Project.getActiveProject();
    const sequence = project ? await project.getActiveSequence() : null;
    if (!sequence) {
      throw new Error("Aucune séquence active.");
    }
    const rawFrameSize = await readMethod(sequence, "getFrameSize", null);
    return {
      sequenceId: String(sequence.guid || sequence.name || ""),
      inPoint: describeTime(await readMethod(sequence, "getInPoint", null)),
      outPoint: describeTime(await readMethod(sequence, "getOutPoint", null)),
      frameSize: rawFrameSize ? { width: Number(rawFrameSize.width), height: Number(rawFrameSize.height) } : null,
      timebase: String(await readMethod(sequence, "getTimebase", ""))
    };
  }

  // Export the sequence frame at its In point into UXP's private temporary folder.
  async function exportPreviewFrame() {
    if (!handles.source || !handles.source.sequence) {
      throw new Error("Capturez d’abord le clip source.");
    }
    const app = handles.source.app;
    if (!app.Exporter || typeof app.Exporter.exportSequenceFrame !== "function") {
      throw new Error("Cette version de Premiere n’expose pas l’export d’image de séquence.");
    }
    const storage = require("uxp").storage.localFileSystem;
    const temporaryFolder = await storage.getTemporaryFolder();
    const frameTime = await handles.source.sequence.getInPoint();
    const frameSize = await handles.source.sequence.getFrameSize();
    const dimensions = getPreviewDimensions(frameSize);
    const fileStem = "pmt-preview-" + Date.now();
    const fileName = fileStem + ".png";
    const exported = await app.Exporter.exportSequenceFrame(
      handles.source.sequence,
      frameTime,
      fileName,
      temporaryFolder.nativePath,
      dimensions.width,
      dimensions.height
    );
    if (!exported) {
      throw new Error("Premiere a refusé l’export de l’image au point In.");
    }
    const imageEntry = await resolveExportedPreview(temporaryFolder, fileStem);
    return {
      url: imageEntry.url,
      fileName: imageEntry.name,
      width: dimensions.width,
      height: dimensions.height,
      time: describeTime(frameTime)
    };
  }

  // Convert a tracked source-media time into its matching sequence time for a rendered review image.
  function getSequenceSecondsForMediaSample(mediaSeconds) {
    if (!handles.source || !handles.source.descriptor) {
      throw new Error("Capturez d’abord le clip source.");
    }
    const descriptor = handles.source.descriptor;
    const speed = Number(descriptor.speed) === 100 ? 1 : Number(descriptor.speed);
    if (descriptor.reversed || !Number.isFinite(speed) || speed <= 0) {
      throw new Error("L’aperçu animé ne prend pas encore en charge le remappage temporel de cette source.");
    }
    return Number(descriptor.start.seconds) + (Number(mediaSeconds) - Number(descriptor.inPoint.seconds)) / speed;
  }

  // Export one PNG at a tracked sample so the panel can replay Premiere-rendered images without HTML video.
  async function exportTrackingPreviewFrame(mediaSeconds, frameIndex, shouldCancel) {
    if (!handles.source || !handles.source.sequence) {
      throw new Error("Capturez d’abord le clip source.");
    }
    const app = handles.source.app;
    if (!app || !app.Exporter || typeof app.Exporter.exportSequenceFrame !== "function" || !app.TickTime || typeof app.TickTime.createWithSeconds !== "function") {
      throw new Error("Cette version de Premiere n’expose pas l’export d’image requis pour l’aperçu animé.");
    }
    if (!trackingPreviewExportContext) {
      const storage = require("uxp").storage.localFileSystem;
      // Reuse these stable values for every PNG: repeated folder and frame-size requests grow noticeably on long reviews.
      trackingPreviewExportContext = {
        temporaryFolder: await storage.getTemporaryFolder(),
        dimensions: getTrackingPreviewDimensions(await handles.source.sequence.getFrameSize())
      };
    }
    const temporaryFolder = trackingPreviewExportContext.temporaryFolder;
    const dimensions = trackingPreviewExportContext.dimensions;
    const fileStem = "pmt-track-preview-" + Date.now() + "-" + Number(frameIndex);
    const exported = await app.Exporter.exportSequenceFrame(
      handles.source.sequence,
      app.TickTime.createWithSeconds(getSequenceSecondsForMediaSample(mediaSeconds)),
      fileStem + ".png",
      temporaryFolder.nativePath,
      dimensions.width,
      dimensions.height
    );
    if (!exported) {
      throw new Error("Premiere a refusé l’export d’une image pour l’aperçu animé.");
    }
    const imageEntry = await resolveExportedPreview(temporaryFolder, fileStem, shouldCancel);
    return { url: imageEntry.url, fileName: imageEntry.name, width: dimensions.width, height: dimensions.height };
  }

  // Export each visible masked sequence frame to an isolated cache without changing track visibility.
  async function exportMaskFrames(startSeconds, endSeconds, frameSeconds, onProgress, shouldCancel) {
    if (!handles.source || !handles.source.sequence) throw new Error("Capturez d’abord le clip source.");
    const { app, sequence } = handles.source;
    const start = Number(startSeconds), end = Number(endSeconds), interval = Number(frameSeconds);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(interval) || interval <= 0 || end <= start) throw new Error("La plage du masque est invalide.");
    const count = Math.ceil((end - start) / interval - 1e-7);
    if (count < 2 || count > 3600) throw new Error("Le suivi de masque nécessite entre 2 et 3600 images.");
    const storage = require("uxp").storage.localFileSystem;
    const parent = await storage.getTemporaryFolder();
    const folder = await parent.createFolder("pmt-mask-" + Date.now() + "-" + Math.floor(Math.random() * 1000000));
    const sourceSize = await sequence.getFrameSize();
    const ratio = Math.min(1, 1280 / Number(sourceSize.width));
    const width = Math.max(1, Math.round(Number(sourceSize.width) * ratio));
    const height = Math.max(1, Math.round(Number(sourceSize.height) * ratio));
    for (let index = 0; index < count; index += 1) {
      if (shouldCancel && shouldCancel()) throw new Error("Tracking cancelled.");
      const stem = "frame-" + String(index).padStart(4, "0");
      const ok = await app.Exporter.exportSequenceFrame(sequence, app.TickTime.createWithSeconds(start + index * interval), stem + ".png", folder.nativePath, width, height);
      if (!ok) throw new Error("Premiere a refusé l’export du masque à l’image " + index + ".");
      await resolveExportedPreview(folder, stem, shouldCancel);
      if (onProgress) onProgress(index + 1, count);
    }
    return { folder: folder.nativePath, count, startSeconds: start, frameSeconds: interval, width, height };
  }

  // Render the active sequence range directly in Premiere, avoiding an Adobe Media Encoder queue.
  async function exportPreviewVideo() {
    if (!handles.source || !handles.source.sequence) {
      throw new Error("Capturez d’abord le clip source.");
    }
    const app = handles.source.app;
    if (!app.EncoderManager || typeof app.EncoderManager.getManager !== "function") {
      throw new Error("Cette version de Premiere n’expose pas le rendu vidéo direct.");
    }
    const exportType = app.Constants && app.Constants.ExportType ? app.Constants.ExportType.IMMEDIATELY : undefined;
    if (exportType === undefined) {
      throw new Error("Premiere n’expose pas le mode d’export immédiat requis pour la prévisualisation vidéo.");
    }
    const encoderManager = await app.EncoderManager.getManager();
    if (!encoderManager || typeof encoderManager.exportSequence !== "function") {
      throw new Error("Le gestionnaire d’export Premiere est indisponible.");
    }
    const storage = require("uxp").storage.localFileSystem;
    const temporaryFolder = await storage.getTemporaryFolder();
    const pluginFolder = await storage.getPluginFolder();
    const fileStem = "pmt-preview-video-" + Date.now();
    const fileName = fileStem + ".mp4";
    const outputPath = joinNativePath(temporaryFolder.nativePath, fileName);
    const presetPath = joinNativePath(pluginFolder.nativePath, "assets/presets/pmt-preview-h264.epr");
    // The bundled H.264 preset is required by Premiere even for an immediate in-app export.
    const accepted = await encoderManager.exportSequence(handles.source.sequence, exportType, outputPath, presetPath, false);
    if (!accepted) {
      throw new Error("Premiere a refusé le rendu vidéo direct.");
    }
    const rendered = await resolveExportedPreviewVideo(temporaryFolder, fileStem);
    return {
      url: createUxpFileUrl(rendered.nativePath),
      fileName: rendered.name,
      nativePath: rendered.nativePath
    };
  }

  // Expose whether the fragile source proxy is still available for the current panel session.
  function getHandleStatus() {
    return {
      source: Boolean(handles.source && handles.source.item)
    };
  }

  // Build the same stable timeline identity used by the captured source descriptor.
  async function getItemIdentity(sequence, item) {
    const projectItem = await item.getProjectItem();
    const trackIndex = Number(await readMethod(item, "getTrackIndex", -1));
    const start = describeTime(await readMethod(item, "getStartTime", null));
    const projectItemId = projectItem && typeof projectItem.getId === "function" ? String(projectItem.getId()) : "";
    const sequenceId = String(sequence.guid || sequence.name || "");
    return [sequenceId, trackIndex, start.ticks, projectItemId].join(":");
  }

  // A preferred index alone can point to intrinsic Motion. Never animate an unrelated
  // component or guess between multiple instances when Premiere moves the insertion.
  async function resolveInsertedEffect(chain, preferredIndex, matchName, aliases) {
    const count = chain.getComponentCount();
    const matches = [];
    for (let index = 0; index < count; index += 1) {
      const component = chain.getComponentAtIndex(index);
      const id = await readMethod(component, "getMatchName", "");
      if (id ? id !== matchName : !aliases.includes(normalizeLabel(await readMethod(component, "getDisplayName", "")))) continue;
      if (!component || typeof component.getParamCount !== "function" || !component.getParamCount()) continue;
      if (index === preferredIndex) return component;
      matches.push(component);
    }
    return matches.length === 1 ? matches[0] : null;
  }

  function resolveInsertedTransform(chain, preferredIndex, matchName) {
    return resolveInsertedEffect(chain, preferredIndex, matchName, ["transform", "transformation", "transformar", "transformieren", "trasformazione"]);
  }

  function resolveInsertedCornerPin(chain, preferredIndex, matchName) {
    return resolveInsertedEffect(chain, preferredIndex, matchName, ["cornerpin", "epingledecoin", "quatrecoins"]);
  }

  // A fresh Corner Pin starts as a rectangle. Sort its PointF values clockwise
  // from top left, independent of language, units and the host's parameter order.
  async function findCornerPinParams(component, time) {
    const controls = listControls(component);
    const names = controls.map((control) => control.name);
    const corners = [];
    const labels = [
      ["upperleft", "topleft", "hautgauche", "coinsuperieurgauche", "superiorizquierdo", "superiorizquierda", "左上"],
      ["upperright", "topright", "hautdroit", "coinsuperieurdroit", "superiorderecho", "superiorderecha", "右上"],
      ["lowerright", "bottomright", "basdroit", "coininferieurdroit", "inferiorderecho", "inferiorderecha", "右下"],
      ["lowerleft", "bottomleft", "basgauche", "coininferieurgauche", "inferiorizquierdo", "inferiorizquierda", "左下"]
    ];
    for (const { param, label } of controls) {
      const point = readPointValue(await readMotionParamValue(param, time));
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) corners.push({ param, point, label });
    }
    if (corners.length === 4) {
      // Explicit corner labels also work when a host returns non-rectangular defaults.
      const named = labels.map((aliases) => corners.find(({ label }) => aliases.some((alias) => label.endsWith(alias))));
      if (named.every(Boolean)) {
        return { params: named.map(({ param }) => param), initialCorners: named.map(({ point }) => point) };
      }
      corners.sort((a, b) => a.point.y - b.point.y || a.point.x - b.point.x);
      const [tl, tr, bl, br] = corners.map(({ point }) => point);
      if (tl.x < tr.x && tl.y < bl.y && tl.y === tr.y && bl.y === br.y && tl.x === bl.x && tr.x === br.x) {
        const ordered = [corners[0], corners[1], corners[3], corners[2]];
        return { params: ordered.map(({ param }) => param), initialCorners: ordered.map(({ point }) => point) };
      }
    }
    throw new Error("Les quatre coins de Corner Pin sont ambigus. Paramètres exposés : " + (names.join(", ") || "aucun"));
  }

  // Map one tracked sequence corner through the inverse target Motion transform expected by Corner Pin.
  function getCornerPinValue(context, targetFrame, motion, corner) {
    if (!root.PMT_TRAJECTORY || typeof root.PMT_TRAJECTORY.computeCornerPinPoint !== "function") {
      throw new Error("Le convertisseur de coordonnées Corner Pin est indisponible.");
    }
    return root.PMT_TRAJECTORY.computeCornerPinPoint(context.frameSize, targetFrame, motion, corner);
  }

  // Add a Transform effect and write every valid native sample to one destination clip.
  async function applyTrackingToItem(context, item, keyframes, preserveSourceTime) {
    const chain = await item.getComponentChain();
    const previousCount = chain && typeof chain.getComponentCount === "function" ? chain.getComponentCount() : 0;
    const transform = await createTransformComponent(context.app);
    const canInsert = chain && typeof chain.createInsertComponentAction === "function";
    const preferredIndex = canInsert ? 0 : previousCount;
    executeActions(context.project, [() => canInsert
      ? chain.createInsertComponentAction(transform.component, preferredIndex)
      : chain.createAppendComponentAction(transform.component)], "Motion Tracker : ajouter Transform");
    await waitForHostPaint();

    const updatedChain = await item.getComponentChain();
    const insertedComponent = await resolveInsertedTransform(updatedChain, preferredIndex, transform.matchName);
    if (!insertedComponent) {
      throw new Error("L’effet Transform a été ajouté mais son composant attaché reste introuvable.");
    }
    const positionResult = await findSurfaceMotionParams(insertedComponent, { scale: false, rotation: false });
    if (!positionResult.params.position) {
      throw new Error("Le paramètre Position est introuvable. Paramètres exposés : " + (positionResult.names.join(", ") || "aucun"));
    }
    const positionParam = positionResult.params.position;
    const inPoint = await item.getInPoint();
    const outPoint = await item.getOutPoint();
    const targetKeyframes = getKeyframesForTarget(inPoint, outPoint, keyframes, preserveSourceTime);
    const startValue = await positionParam.getStartValue();
    let initialPoint = readPointValue(startValue);
    if (!initialPoint && typeof positionParam.getValueAtTime === "function") {
      // getValueAtTime returns PointF directly on hosts where getStartValue wraps it differently.
      initialPoint = readPointValue(await positionParam.getValueAtTime(inPoint));
    }
    if (!initialPoint) {
      throw new Error("Premiere n’a pas renvoyé une valeur Position compatible.");
    }
    const looksNormalized = Math.abs(initialPoint.x) <= 1.5 && Math.abs(initialPoint.y) <= 1.5;
    const targetFrame = looksNormalized ? await getTargetMediaFrame(context, item) : null;
    const motionScale = looksNormalized ? await getTargetMotionScale(item, inPoint) : null;
    const positionScale = getPositionScale(context, looksNormalized, targetFrame, motionScale);
    executeActions(context.project, [() => positionParam.createSetTimeVaryingAction(true)], "Motion Tracker : activer Position");
    await waitForHostPaint();
    // Create the keyframe and its action inside Premiere's locked transaction to avoid stale proxies.
    executeActions(context.project, targetKeyframes.map((sample) => () => {
      const value = createPoint(
        context.app,
        initialPoint.x + Number(sample.dx) * positionScale.x,
        initialPoint.y + Number(sample.dy) * positionScale.y
      );
      const keyframe = positionParam.createKeyframe(value);
      keyframe.position = createTimeAtTrackedOffset(context.app, inPoint, sample.clipOffsetSeconds);
      return positionParam.createAddKeyframeAction(keyframe);
    }), "Motion Tracker : appliquer la trajectoire");
    const clipName = await readMethod(item, "getName", "Clip cible");
    const finalSample = targetKeyframes[targetKeyframes.length - 1];
    return {
      clipName: String(clipName),
      matchName: transform.matchName,
      initialPoint,
      finalPoint: {
        x: initialPoint.x + Number(finalSample.dx) * positionScale.x,
        y: initialPoint.y + Number(finalSample.dy) * positionScale.y
      },
      normalized: looksNormalized,
      positionScale,
      targetCoordinateSpace: targetFrame ? targetFrame.coordinateSpace : "pixels",
      keyframeCount: targetKeyframes.length
    };
  }

  // Add Corner Pin and keyframe its four vertices so the selected target fills the tracked planar surface.
  async function applySurfaceTrackingToItem(context, item, keyframes) {
    const chain = await item.getComponentChain();
    const previousCount = chain && typeof chain.getComponentCount === "function" ? chain.getComponentCount() : 0;
    const cornerPin = await createCornerPinComponent(context.app);
    const canInsert = chain && typeof chain.createInsertComponentAction === "function";
    const preferredIndex = canInsert ? 0 : previousCount;
    executeActions(context.project, [() => canInsert
      ? chain.createInsertComponentAction(cornerPin.component, preferredIndex)
      : chain.createAppendComponentAction(cornerPin.component)], "Motion Tracker : ajouter Corner Pin");
    await waitForHostPaint();
    const updatedChain = await item.getComponentChain();
    const insertedComponent = await resolveInsertedCornerPin(updatedChain, preferredIndex, cornerPin.matchName);
    if (!insertedComponent) {
      throw new Error("L’effet Corner Pin a été ajouté mais son composant attaché reste introuvable.");
    }
    const inPoint = await item.getInPoint();
    const outPoint = await item.getOutPoint();
    const targetKeyframes = getKeyframesForTarget(inPoint, outPoint, keyframes);
    const { params, initialCorners } = await findCornerPinParams(insertedComponent, inPoint);
    const targetFrame = await getTargetMediaFrame(context, item);
    const timedSamples = [];
    for (const sample of targetKeyframes) {
      const time = createTimeAtTrackedOffset(context.app, inPoint, sample.clipOffsetSeconds);
      timedSamples.push({ sample, time, motion: await getTargetMotionGeometry(context, item, time, targetFrame) });
    }
    executeActions(context.project, params.map((param) => () => param.createSetTimeVaryingAction(true)), "Motion Tracker : activer Corner Pin");
    await waitForHostPaint();
    const actions = [];
    timedSamples.forEach(({ sample, time, motion }) => {
      sample.corners.forEach((corner, index) => {
        actions.push(() => {
          const value = getCornerPinValue(context, targetFrame, motion, corner);
          const keyframe = params[index].createKeyframe(createPoint(context.app, value.x, value.y));
          keyframe.position = time;
          return params[index].createAddKeyframeAction(keyframe);
        });
      });
    });
    executeActions(context.project, actions, "Motion Tracker : appliquer Surface Corner Pin");
    const clipName = await readMethod(item, "getName", "Clip cible");
    return { clipName: String(clipName), matchName: cornerPin.matchName, keyframeCount: targetKeyframes.length, coordinateSpace: "target-local-normalized", initialCorners };
  }

  // Add Transform keys derived from a tracked surface while deliberately retaining the target's aspect ratio.
  async function applySurfaceMotionTrackingToItem(context, item, keyframes, options) {
    const chain = await item.getComponentChain();
    const previousCount = chain && typeof chain.getComponentCount === "function" ? chain.getComponentCount() : 0;
    const transform = await createTransformComponent(context.app);
    const canInsert = chain && typeof chain.createInsertComponentAction === "function";
    const preferredIndex = canInsert ? 0 : previousCount;
    executeActions(context.project, [() => canInsert
      ? chain.createInsertComponentAction(transform.component, preferredIndex)
      : chain.createAppendComponentAction(transform.component)], "Motion Tracker : ajouter Transform Surface");
    await waitForHostPaint();
    const updatedChain = await item.getComponentChain();
    const insertedComponent = await resolveInsertedTransform(updatedChain, preferredIndex, transform.matchName);
    const parameterResult = await findSurfaceMotionParams(insertedComponent, options);
    const params = parameterResult.params;
    // Transform exposes uniform scale as Scale Height; skip controls the user did not request.
    const applyScale = !options || options.scale !== false;
    const applyRotation = !options || options.rotation !== false;
    if (!params.position || (applyScale && !params.scale) || (applyRotation && !params.rotation)) {
      throw new Error("Les paramètres Transform demandés sont introuvables. Paramètres exposés : " + (parameterResult.names.join(", ") || "aucun"));
    }
    const inPoint = await item.getInPoint();
    const outPoint = await item.getOutPoint();
    const targetKeyframes = getKeyframesForTarget(inPoint, outPoint, keyframes);
    const positionValue = await readMotionParamValue(params.position, inPoint);
    const initialPoint = readPointValue(positionValue);
    const scaleValue = applyScale ? await readMotionParamValue(params.scale, inPoint) : null;
    const initialScale = applyScale ? readScaleValue(scaleValue) : null;
    const rotationValue = applyRotation ? await readMotionParamValue(params.rotation, inPoint) : null;
    const initialRotation = applyRotation ? readScalarValue(rotationValue) : null;
    if (!initialPoint || (applyScale && (!initialScale || initialScale.x <= 0 || initialScale.y <= 0)) || (applyRotation && initialRotation === null)) {
      throw new Error("Premiere n’a pas renvoyé les valeurs Transform initiales compatibles.");
    }
    const looksNormalized = Math.abs(initialPoint.x) <= 1.5 && Math.abs(initialPoint.y) <= 1.5;
    const targetFrame = looksNormalized ? await getTargetMediaFrame(context, item) : null;
    const motionScale = looksNormalized ? await getTargetMotionScale(item, inPoint) : null;
    const positionScale = getPositionScale(context, looksNormalized, targetFrame, motionScale);
    let trackedPivot = null;
    let destinationPivot = null;
    let sourceMotionScale = null;
    let sourceMotionRotation = 0;
    let targetMotionRotation = 0;
    if (options && options.sequenceCoordinates && targetKeyframes[0].referencePoint) {
      // Mask images are rendered in sequence space, so their pivot already includes the source clip's Motion.
      const targetSize = targetFrame || await getTargetMediaFrame(context, item);
      const targetGeometry = await getTargetMotionGeometry(context, item, inPoint, targetSize);
      const reference = targetKeyframes[0].referencePoint;
      sourceMotionScale = { x: 1, y: 1 };
      targetMotionRotation = Number(targetGeometry.rotation || 0);
      trackedPivot = { x: Number(reference.x) * Number(context.frameSize.width), y: Number(reference.y) * Number(context.frameSize.height) };
      const localPosition = getHostPointPixels(initialPoint, targetSize);
      const targetOffset = rotateMotionVector({
        x: (localPosition.x - targetGeometry.anchor.x) * targetGeometry.scale.x / 100,
        y: (localPosition.y - targetGeometry.anchor.y) * targetGeometry.scale.y / 100
      }, targetMotionRotation);
      destinationPivot = { x: targetGeometry.position.x + targetOffset.x, y: targetGeometry.position.y + targetOffset.y };
    } else if (options && options.sourceFrame && targetKeyframes[0].referencePoint) {
      // Convert the source reference and the target Transform position into the same sequence pixel space.
      const sourceTime = await handles.source.item.getInPoint();
      const sourceGeometry = await getTargetMotionGeometry(context, handles.source.item, sourceTime, options.sourceFrame);
      const targetSize = targetFrame || await getTargetMediaFrame(context, item);
      const targetGeometry = await getTargetMotionGeometry(context, item, inPoint, targetSize);
      const reference = targetKeyframes[0].referencePoint;
      sourceMotionScale = {
        x: Number(options.sourceFrame.width) * sourceGeometry.scale.x / (100 * Number(context.frameSize.width)),
        y: Number(options.sourceFrame.height) * sourceGeometry.scale.y / (100 * Number(context.frameSize.height))
      };
      sourceMotionRotation = Number(sourceGeometry.rotation || 0);
      targetMotionRotation = Number(targetGeometry.rotation || 0);
      const sourceOffset = rotateMotionVector({
        x: (Number(reference.x) * Number(options.sourceFrame.width) - sourceGeometry.anchor.x) * sourceGeometry.scale.x / 100,
        y: (Number(reference.y) * Number(options.sourceFrame.height) - sourceGeometry.anchor.y) * sourceGeometry.scale.y / 100
      }, sourceMotionRotation);
      trackedPivot = { x: sourceGeometry.position.x + sourceOffset.x, y: sourceGeometry.position.y + sourceOffset.y };
      const localPosition = getHostPointPixels(initialPoint, targetSize);
      const targetOffset = rotateMotionVector({
        x: (localPosition.x - targetGeometry.anchor.x) * targetGeometry.scale.x / 100,
        y: (localPosition.y - targetGeometry.anchor.y) * targetGeometry.scale.y / 100
      }, targetMotionRotation);
      destinationPivot = { x: targetGeometry.position.x + targetOffset.x, y: targetGeometry.position.y + targetOffset.y };
    }
    executeActions(context.project, [
      () => params.position.createSetTimeVaryingAction(true),
      ...(applyScale ? [() => params.scale.createSetTimeVaryingAction(true)] : []),
      ...(applyRotation ? [() => params.rotation.createSetTimeVaryingAction(true)] : [])
    ], "Motion Tracker : activer Transform Surface");
    await waitForHostPaint();
    const actions = [];
    targetKeyframes.forEach((sample) => {
      const time = createTimeAtTrackedOffset(context.app, inPoint, sample.clipOffsetSeconds);
      let movement = sample;
      if (trackedPivot) {
        // Motion rotates the effect's local translation; undo it before writing Transform Position.
        const width = Number(context.frameSize.width);
        const height = Number(context.frameSize.height);
        const sourceDelta = rotateMotionVector({
          x: Number(sample.dx) * sourceMotionScale.x * width,
          y: Number(sample.dy) * sourceMotionScale.y * height
        }, sourceMotionRotation);
        const sequenceMovement = root.PMT_TRAJECTORY.compensateTrackingPivot(Object.assign({}, sample, {
          dx: sourceDelta.x / width, dy: sourceDelta.y / height
        }), trackedPivot, destinationPivot, context.frameSize);
        const localDelta = rotateMotionVector({ x: sequenceMovement.dx * width, y: sequenceMovement.dy * height }, -targetMotionRotation);
        movement = { dx: localDelta.x / width, dy: localDelta.y / height };
      }
      actions.push(() => {
        const keyframe = params.position.createKeyframe(createPoint(context.app, initialPoint.x + Number(movement.dx) * positionScale.x, initialPoint.y + Number(movement.dy) * positionScale.y));
        keyframe.position = time;
        return params.position.createAddKeyframeAction(keyframe);
      });
      if (applyScale) actions.push(() => {
        const keyframe = params.scale.createKeyframe(createScaledValue(context.app, scaleValue, initialScale, Number(sample.scale)));
        keyframe.position = time;
        return params.scale.createAddKeyframeAction(keyframe);
      });
      if (applyRotation) actions.push(() => {
        const keyframe = params.rotation.createKeyframe(initialRotation + Number(sample.rotation));
        keyframe.position = time;
        return params.rotation.createAddKeyframeAction(keyframe);
      });
    });
    executeActions(context.project, actions, "Motion Tracker : appliquer Mouvement Surface");
    const clipName = await readMethod(item, "getName", "Clip cible");
    return { clipName: String(clipName), matchName: transform.matchName, keyframeCount: targetKeyframes.length, mode: "shape-preserving", positionScale };
  }

  // Apply the analysed frame-by-frame trajectory to every selected destination clip.
  async function applyTracking(keyframes) {
    if (!getHandleStatus().source) {
      throw new Error("Capturez d’abord le clip source.");
    }
    if (!Array.isArray(keyframes) || keyframes.length < 2) {
      throw new Error("Analysez au moins deux images valides avant d’appliquer la trajectoire.");
    }
    const context = await getSelectionContext();
    if (String(context.sequence.guid || context.sequence.name || "") !== handles.source.descriptor.sequenceId) {
      throw new Error("Les clips de destination doivent appartenir à la séquence du tracking.");
    }
    const targets = [];
    for (const item of context.videoItems) {
      const identity = await getItemIdentity(context.sequence, item);
      if (identity !== handles.source.descriptor.id) {
        targets.push(item);
      }
    }
    if (!targets.length) {
      throw new Error("Sélectionnez au moins un clip de destination différent du clip source.");
    }
    const results = [];
    for (const item of targets) {
      results.push(await applyTrackingToItem(context, item, keyframes));
    }
    return results;
  }

  // Apply inverse Position keyframes directly to the captured source clip for 2D point stabilisation.
  async function applyReverseTracking(keyframes) {
    if (!getHandleStatus().source) {
      throw new Error("Capturez d’abord le clip source.");
    }
    if (!Array.isArray(keyframes) || keyframes.length < 2) {
      throw new Error("Analysez au moins deux images valides avant le reverse tracking.");
    }
    const context = await getSelectionContext();
    if (String(context.sequence.guid || context.sequence.name || "") !== handles.source.descriptor.sequenceId) {
      throw new Error("Le clip source doit appartenir à la séquence active.");
    }
    return applyTrackingToItem(context, handles.source.item, keyframes, true);
  }

  // Count valid destination clips before applying so the panel can explain an empty selection without a failed transaction.
  async function getDestinationSelectionStatus() {
    if (!getHandleStatus().source) {
      return { targetCount: 0, sameSequence: false };
    }
    const context = await getSelectionContext();
    const sameSequence = String(context.sequence.guid || context.sequence.name || "") === handles.source.descriptor.sequenceId;
    let targetCount = 0;
    if (sameSequence) {
      for (const item of context.videoItems) {
        if (await getItemIdentity(context.sequence, item) !== handles.source.descriptor.id) {
          targetCount += 1;
        }
      }
    }
    return { targetCount, sameSequence };
  }

  // Apply the completed planar trajectory only to destination items in the captured source sequence.
  async function applySurfaceTracking(keyframes) {
    if (!getHandleStatus().source) {
      throw new Error("Capturez d’abord le clip source.");
    }
    if (!Array.isArray(keyframes) || keyframes.length < 2) {
      throw new Error("Analysez au moins deux images de surface valides avant d’appliquer Corner Pin.");
    }
    const context = await getSelectionContext();
    if (String(context.sequence.guid || context.sequence.name || "") !== handles.source.descriptor.sequenceId) {
      throw new Error("Les clips de destination doivent appartenir à la séquence du tracking.");
    }
    const targets = [];
    for (const item of context.videoItems) {
      if (await getItemIdentity(context.sequence, item) !== handles.source.descriptor.id) {
        targets.push(item);
      }
    }
    if (!targets.length) {
      throw new Error("Sélectionnez au moins un clip de destination différent du clip source.");
    }
    const results = [];
    for (const item of targets) {
      results.push(await applySurfaceTrackingToItem(context, item, keyframes));
    }
    return results;
  }

  // Apply a tracked surface as translation, rotation and uniform scale instead of a Corner Pin warp.
  async function applySurfaceMotionTracking(keyframes, options) {
    if (!getHandleStatus().source) {
      throw new Error("Capturez d’abord le clip source.");
    }
    if (!Array.isArray(keyframes) || keyframes.length < 2) {
      throw new Error("Analysez au moins deux images de surface valides avant d’appliquer le mouvement.");
    }
    const context = await getSelectionContext();
    if (String(context.sequence.guid || context.sequence.name || "") !== handles.source.descriptor.sequenceId) {
      throw new Error("Les clips de destination doivent appartenir à la séquence du tracking.");
    }
    const targets = [];
    for (const item of context.videoItems) {
      if (await getItemIdentity(context.sequence, item) !== handles.source.descriptor.id) {
        targets.push(item);
      }
    }
    if (!targets.length) {
      throw new Error("Sélectionnez au moins un clip de destination différent du clip source.");
    }
    const results = [];
    for (const item of targets) {
      results.push(await applySurfaceMotionTrackingToItem(context, item, keyframes, options));
    }
    return results;
  }

  root.PMT_PREMIERE = {
    captureSelectedClip,
    chooseSourceMediaFile,
    getSourcePreviewVideo,
    getActiveRange,
    exportPreviewFrame,
    exportTrackingPreviewFrame,
    exportMaskFrames,
    exportPreviewVideo,
    getHandleStatus,
    getDestinationSelectionStatus,
    applyTracking,
    applyReverseTracking,
    applySurfaceTracking,
    applySurfaceMotionTracking
  };
}(window));
