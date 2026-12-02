<script lang="ts">
	/**
	 * Videoanalyse im Vollbild: Bild-für-Bild-Drehrad, Zeitlupe, Zeichenwerkzeuge
	 * (Linie, Pfeil, Freihand, Kreis, Winkel) und Stoppuhr.
	 *
	 * Für flüssiges Spulen werden beim Öffnen alle Bilder einmal im Browser dekodiert
	 * (siehe frames.ts). Bis das fertig ist bzw. wenn der Browser das Video nicht selbst
	 * dekodieren kann, wird das normale <video>-Element benutzt.
	 */
	import {
		ArrowUpRight,
		ChevronLeft,
		ChevronRight,
		Circle,
		Minus,
		Pause,
		PenLine,
		Play,
		Timer,
		Trash2,
		TriangleRight,
		Undo2,
		X
	} from '@lucide/svelte';
	import { onMount, untrack } from 'svelte';
	import { angleAt, frameIndexAt } from '#lib/video/analysis.ts';
	import type { Frame, FrameSet } from '#lib/video/frames.ts';

	let {
		videoId,
		src,
		poster,
		title,
		subtitle,
		closeHref
	}: {
		videoId: string;
		src: string;
		/** Vorschaubild, solange noch nichts geladen ist */
		poster?: string;
		title: string;
		subtitle: string;
		closeHref: string;
	} = $props();

	// ---------------------------------------------------------------------------------
	// Laden und Bilder vorbereiten
	// ---------------------------------------------------------------------------------
	let video = $state<HTMLVideoElement | null>(null);
	let canvas = $state<HTMLCanvasElement | null>(null);
	let stage = $state<HTMLDivElement | null>(null);
	let root = $state<HTMLDivElement | null>(null);
	let loadProgress = $state(0);
	let decodeProgress = $state(0);
	let status = $state<'loading' | 'decoding' | 'ready' | 'video-only' | 'error'>('loading');
	let errorText = $state('');

	/** Fertig dekodierte Bilder (nicht reaktiv – kann groß werden). */
	let frames: Frame[] = [];
	let frameCount = $state(0);
	let natW = $state(0);
	let natH = $state(0);
	let duration = $state(0);
	let unsubscribe = () => {};
	let destroyed = false;

	const lastDecoded = () => (frames.length ? frames[frames.length - 1].t : -1);

	/** Fertige Bilder übernehmen (sofort aus dem Speicher oder nach dem Berechnen). */
	function useFrames(result: FrameSet) {
		frames = result.frames;
		frameCount = frames.length;
		if (!natW) {
			natW = result.width;
			natH = result.height;
		}
		duration = Math.max(duration, result.duration, frames[frames.length - 1].t);
		status = 'ready';
		if (!playing) setTime(current);
	}

	let rebuilt = false;

	/** Gespeicherte Bilder lassen sich nicht anzeigen: verwerfen und einmal neu berechnen. */
	async function rebuild() {
		const { forgetFrames } = await import('#lib/video/frame-store.ts');
		await forgetFrames(videoId);
		for (const b of bitmaps.values()) if ('close' in b) b.close();
		bitmaps.clear();
		frames = [];
		frameCount = 0;
		shownIndex = -1;
		mode = 'video';
		seekVideo(current);
		if (rebuilt) {
			status = 'video-only';
			return;
		}
		rebuilt = true;
		status = 'loading';
		await load();
	}

	async function load() {
		// Schon einmal vorbereitet? Dann sofort loslegen (Arbeitsspeicher oder Gerät).
		const { framesInMemory, getFrames } = await import('#lib/video/frame-store.ts');
		const cached = framesInMemory(videoId);
		if (cached) {
			useFrames(cached);
			return;
		}
		const job = getFrames(videoId, src, (phase, p, list) => {
			if (status === 'ready') return;
			status = phase === 'download' ? 'loading' : 'decoding';
			if (phase === 'download') loadProgress = p;
			else {
				decodeProgress = p;
				frames = list;
				frameCount = list.length;
				// Erste fertige Bilder gleich zeigen (sonst bliebe es auf dem iPhone schwarz)
				if (shownIndex < 0 && list.length && !playing) setTime(current);
			}
		});
		unsubscribe = job.unsubscribe;
		const result = await job.promise;
		if (destroyed) return;
		if (!result?.frames.length) {
			status = 'video-only';
			return;
		}
		useFrames(result);
	}

	function onMeta() {
		if (!video) return;
		if (video.videoWidth && video.videoHeight) {
			natW = video.videoWidth;
			natH = video.videoHeight;
		}
		if (Number.isFinite(video.duration)) duration = Math.max(duration, video.duration);
	}

	// ---------------------------------------------------------------------------------
	// Bühne: Video/Bild mittig einpassen, Zeichenebene liegt genau darüber
	// ---------------------------------------------------------------------------------
	let stageW = $state(0);
	let stageH = $state(0);
	const rect = $derived.by(() => {
		const w = natW || 9;
		const h = natH || 16;
		const s = Math.min(stageW / w, stageH / h) || 0;
		const rw = w * s;
		const rh = h * s;
		return { left: (stageW - rw) / 2, top: (stageH - rh) / 2, width: rw, height: rh };
	});
	/** Bildpunkte pro CSS-Pixel – damit Pfeilspitzen und Texte überall gleich groß wirken */
	const unit = $derived(rect.width ? (natW || 9) / rect.width : 1);

	// ---------------------------------------------------------------------------------
	// Zoom: zwei Finger (bzw. Mausrad) zoomen, ein Finger verschiebt, wenn hineingezoomt.
	// Video, Bilder und Zeichnungen liegen in derselben Ebene und zoomen gemeinsam.
	// ---------------------------------------------------------------------------------
	const ZOOM_MAX = 8;
	let zoom = $state(1);
	let panX = $state(0);
	let panY = $state(0);

	function clampPan() {
		panX = Math.min(0, Math.max(rect.width * (1 - zoom), panX));
		panY = Math.min(0, Math.max(rect.height * (1 - zoom), panY));
	}
	/** Punkt (relativ zum Bild-Rahmen) bleibt beim Zoomen an derselben Stelle */
	function zoomAround(next: number, cx: number, cy: number, from = { zoom, panX, panY }) {
		const z = Math.min(ZOOM_MAX, Math.max(1, next));
		const px = (cx - from.panX) / from.zoom;
		const py = (cy - from.panY) / from.zoom;
		zoom = z;
		panX = cx - px * z;
		panY = cy - py * z;
		clampPan();
	}
	function resetZoom() {
		zoom = 1;
		panX = 0;
		panY = 0;
	}
	/** Bildschirm-Koordinaten → relativ zum (ungezoomten) Bild-Rahmen */
	function local(x: number, y: number) {
		const r = stage!.getBoundingClientRect();
		return { x: x - r.left - rect.left, y: y - r.top - rect.top };
	}

	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nur Gestenverfolgung, nicht für die Anzeige
	const pointers = new Map<number, { x: number; y: number }>();
	let pinch: {
		dist: number;
		mid: { x: number; y: number };
		zoom: number;
		panX: number;
		panY: number;
	} | null = null;
	let drag: { x: number; y: number; panX: number; panY: number } | null = null;
	let dragged = false;

	function pinchStart() {
		const [a, b] = [...pointers.values()];
		pinch = {
			dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
			mid: local((a.x + b.x) / 2, (a.y + b.y) / 2),
			zoom,
			panX,
			panY
		};
		drag = null;
	}
	function gestureDown(e: PointerEvent) {
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.size === 2) {
			// zweiter Finger: Zeichnen abbrechen, stattdessen zoomen
			draft = null;
			e.stopPropagation();
			pinchStart();
		} else if (pointers.size === 1 && zoom > 1 && !tool) {
			drag = { x: e.clientX, y: e.clientY, panX, panY };
			dragged = false;
		}
	}
	function gestureMove(e: PointerEvent) {
		if (!pointers.has(e.pointerId)) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pinch && pointers.size >= 2) {
			const [a, b] = [...pointers.values()];
			const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
			const z = pinch.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist);
			// Bildpunkt unter der Fingermitte folgt der Fingermitte (zoomen + verschieben)
			const px = (pinch.mid.x - pinch.panX) / pinch.zoom;
			const py = (pinch.mid.y - pinch.panY) / pinch.zoom;
			zoom = Math.min(ZOOM_MAX, Math.max(1, z));
			panX = mid.x - px * zoom;
			panY = mid.y - py * zoom;
			clampPan();
			e.stopPropagation();
		} else if (drag) {
			const dx = e.clientX - drag.x;
			const dy = e.clientY - drag.y;
			if (Math.hypot(dx, dy) > 6) dragged = true;
			panX = drag.panX + dx;
			panY = drag.panY + dy;
			clampPan();
		}
	}
	function gestureUp(e: PointerEvent) {
		pointers.delete(e.pointerId);
		if (pointers.size < 2) pinch = null;
		if (pointers.size === 0) drag = null;
		if (zoom < 1.02) resetZoom();
	}
	function onWheel(e: WheelEvent) {
		e.preventDefault();
		const p = local(e.clientX, e.clientY);
		zoomAround(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
		if (zoom < 1.02) resetZoom();
	}
	/** Nach dem Verschieben kein Abspielen/Pausieren auslösen */
	function onClickCapture(e: MouseEvent) {
		if (dragged) {
			e.stopPropagation();
			e.preventDefault();
			dragged = false;
		}
	}
	// Fenstergröße geändert: Ausschnitt neu einpassen
	$effect(() => {
		void rect.width;
		void rect.height;
		untrack(clampPan);
	});

	// ---------------------------------------------------------------------------------
	// Zeit, Bilder zeigen, Abspielen
	// ---------------------------------------------------------------------------------
	let current = $state(0);
	let playing = $state(false);
	let mode = $state<'video' | 'frames'>('video');
	const SPEEDS = [1, 0.5, 0.25, 0.1];
	let speed = $state(1);

	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- reiner Zwischenspeicher, nicht für die Anzeige
	const bitmaps = new Map<number, ImageBitmap | HTMLImageElement>();
	let failures = 0;
	let drawingFrame = false;
	let wantedIndex: number | null = null;
	let shownIndex = $state(-1);

	/** JPEG → Bild; falls createImageBitmap scheitert (ältere iPhones), über ein <img>. */
	async function decodeImage(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
		if (!blob.size) throw new Error('leer');
		try {
			return await createImageBitmap(blob);
		} catch {
			const url = URL.createObjectURL(blob);
			try {
				const img = new Image();
				img.src = url;
				await img.decode();
				return img;
			} finally {
				URL.revokeObjectURL(url);
			}
		}
	}

	async function showIndex(i: number) {
		wantedIndex = i;
		if (drawingFrame) return;
		drawingFrame = true;
		try {
			while (wantedIndex !== null) {
				const j = wantedIndex;
				wantedIndex = null;
				const f = frames[j];
				if (!f || !canvas) continue;
				let bmp = bitmaps.get(j);
				if (!bmp) {
					try {
						bmp = await decodeImage(f.jpeg);
					} catch {
						failures++;
						// Bilder kaputt (z. B. Speicher nach Neustart nicht lesbar) → neu berechnen
						if (shownIndex < 0 || failures >= 3) {
							failures = 0;
							void rebuild();
							return;
						}
						continue;
					}
					bitmaps.set(j, bmp);
					// kleiner Zwischenspeicher, älteste zuerst raus
					if (bitmaps.size > 40) {
						const oldest = bitmaps.keys().next().value as number;
						const old = bitmaps.get(oldest);
						if (old && 'close' in old) old.close();
						bitmaps.delete(oldest);
					}
				}
				const w = 'naturalWidth' in bmp ? bmp.naturalWidth : bmp.width;
				const h = 'naturalHeight' in bmp ? bmp.naturalHeight : bmp.height;
				if (canvas.width !== w) canvas.width = w;
				if (canvas.height !== h) canvas.height = h;
				canvas.getContext('2d')?.drawImage(bmp, 0, 0);
				shownIndex = j;
			}
		} finally {
			drawingFrame = false;
		}
	}

	let seekWanted: number | null = null;
	function seekVideo(t: number) {
		if (!video) return;
		if (video.seeking) seekWanted = t;
		else video.currentTime = t;
	}
	function onSeeked() {
		if (video && seekWanted !== null) {
			const t = seekWanted;
			seekWanted = null;
			video.currentTime = t;
		}
	}

	/** Springt zu Zeit t (Sekunden) – mit fertigem Einzelbild, sonst über das Video. */
	function setTime(t: number) {
		const max = duration || lastDecoded();
		current = Math.min(Math.max(0, t), Math.max(0, max));
		if (frames.length && current <= lastDecoded() + 0.001) {
			mode = 'frames';
			void showIndex(frameIndexAt(frames, current));
		} else {
			mode = 'video';
			seekVideo(current);
		}
	}

	const frameDuration = () => {
		if (frames.length > 1) return (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1);
		return 1 / 30;
	};

	function step(d: number) {
		pause();
		if (frames.length && current <= lastDecoded() + 0.001) {
			const i = Math.min(Math.max(frameIndexAt(frames, current) + d, 0), frames.length - 1);
			setTime(frames[i].t);
		} else setTime(current + d * frameDuration());
	}

	let raf = 0;
	let lastTick = 0;
	function tick(now: number) {
		if (!playing) return;
		if (mode === 'frames') {
			const dt = Math.min(0.1, (now - lastTick) / 1000);
			lastTick = now;
			const next = current + dt * speed;
			if (next >= (duration || lastDecoded())) {
				setTime(duration || lastDecoded());
				pause();
				return;
			}
			if (next > lastDecoded()) {
				// Rest noch nicht dekodiert: mit dem Video weiterspielen
				startVideo(next);
				return;
			}
			setTime(next);
		} else if (video) {
			current = video.currentTime;
		}
		raf = requestAnimationFrame(tick);
	}

	function startVideo(from: number) {
		if (!video) return;
		mode = 'video';
		video.playbackRate = speed;
		video.currentTime = from;
		void video.play().catch(() => (playing = false));
	}

	function play() {
		if (playing) return;
		if (current >= (duration || 0) - 0.01) current = 0;
		playing = true;
		if (frames.length && current < lastDecoded()) {
			mode = 'frames';
			lastTick = performance.now();
		} else startVideo(current);
		raf = requestAnimationFrame(tick);
	}

	function pause() {
		if (!playing && video?.paused !== false) return;
		playing = false;
		cancelAnimationFrame(raf);
		if (video && !video.paused) {
			video.pause();
			current = video.currentTime;
			setTime(current);
		}
	}

	function togglePlay() {
		if (playing) pause();
		else play();
	}

	function cycleSpeed() {
		speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
		if (video) video.playbackRate = speed;
	}

	// ---------------------------------------------------------------------------------
	// Fortschrittsbalken und Drehrad
	// ---------------------------------------------------------------------------------
	let barDrag = false;
	function barTo(e: PointerEvent) {
		const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
		setTime(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * duration);
	}

	const PX_PER_FRAME = 7;
	const TICK_GAP = 14;
	let jogOffset = $state(0);
	let jogActive = $state(false);
	let jogLastX = 0;
	let jogAccum = 0;
	let jogVelocity = 0;
	let jogLastT = 0;
	let flingRaf = 0;

	function jogBy(dx: number) {
		jogOffset += dx;
		jogAccum += dx;
		const steps = Math.trunc(jogAccum / PX_PER_FRAME);
		if (steps) {
			jogAccum -= steps * PX_PER_FRAME;
			step(-steps); // nach links ziehen = vorwärts
		}
	}

	function jogDown(e: PointerEvent) {
		cancelAnimationFrame(flingRaf);
		pause();
		jogActive = true;
		jogLastX = e.clientX;
		jogLastT = performance.now();
		jogVelocity = 0;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function jogMove(e: PointerEvent) {
		if (!jogActive) return;
		const dx = e.clientX - jogLastX;
		const now = performance.now();
		jogVelocity = dx / Math.max(1, now - jogLastT);
		jogLastX = e.clientX;
		jogLastT = now;
		jogBy(dx);
	}

	function jogUp() {
		if (!jogActive) return;
		jogActive = false;
		// Schwung: langsam auslaufen lassen
		let v = jogVelocity * 16;
		const fling = () => {
			if (Math.abs(v) < 0.5) return;
			jogBy(v);
			v *= 0.9;
			flingRaf = requestAnimationFrame(fling);
		};
		if (Math.abs(v) > 2) flingRaf = requestAnimationFrame(fling);
	}

	const TICKS = Array.from({ length: 80 }, (_, i) => i);
	const tickShift = $derived((((jogOffset % TICK_GAP) + TICK_GAP) % TICK_GAP) - TICK_GAP);

	// ---------------------------------------------------------------------------------
	// Stoppuhr
	// ---------------------------------------------------------------------------------
	let timerStart = $state<number | null>(null);
	const elapsed = $derived(timerStart === null ? 0 : current - timerStart);

	function toggleTimer() {
		timerStart = timerStart === null ? current : null;
	}

	// ---------------------------------------------------------------------------------
	// Zeichnen
	// ---------------------------------------------------------------------------------
	type Tool = 'line' | 'arrow' | 'free' | 'circle' | 'angle';
	interface P {
		x: number;
		y: number;
	}
	type Shape =
		| { kind: 'line' | 'arrow'; a: P; b: P; color: string }
		| { kind: 'free'; pts: P[]; color: string }
		| { kind: 'circle'; c: P; r: number; color: string }
		| { kind: 'angle'; a: P; b: P; c: P | null; color: string };

	const TOOLS: { key: Tool; label: string; icon: typeof Minus }[] = [
		{ key: 'line', label: 'Linie', icon: Minus },
		{ key: 'arrow', label: 'Pfeil', icon: ArrowUpRight },
		{ key: 'free', label: 'Freihand', icon: PenLine },
		{ key: 'circle', label: 'Kreis', icon: Circle },
		{ key: 'angle', label: 'Winkel', icon: TriangleRight }
	];
	const COLORS = ['#ff7a1a', '#facc15', '#22d3ee', '#4ade80', '#ffffff'];

	let tool = $state<Tool | null>(null);
	let color = $state(COLORS[0]);
	let shapes = $state<Shape[]>([]);
	let draft = $state<Shape | null>(null);
	/** Winkel: erst Strecke ziehen, dann den dritten Punkt antippen */
	let pendingAngle = $state<Extract<Shape, { kind: 'angle' }> | null>(null);
	/** Normale HTML-Ebene für die Fingereingaben – Safari ignoriert touch-action auf SVG
	 *  und bricht sonst nach kurzer Bewegung ab (Scrollen/Zoomen übernimmt). */
	let overlay = $state<HTMLDivElement | null>(null);

	function toPoint(e: PointerEvent): P {
		const r = overlay!.getBoundingClientRect();
		return {
			x: ((e.clientX - r.left) / r.width) * (natW || 9),
			y: ((e.clientY - r.top) / r.height) * (natH || 16)
		};
	}

	function drawDown(e: PointerEvent) {
		if (!tool || !overlay) return;
		pause();
		overlay.setPointerCapture(e.pointerId);
		const p = toPoint(e);
		if (tool === 'angle' && pendingAngle) {
			pendingAngle = { ...pendingAngle, c: p };
			return;
		}
		if (tool === 'line' || tool === 'arrow') draft = { kind: tool, a: p, b: p, color };
		else if (tool === 'free') draft = { kind: 'free', pts: [p], color };
		else if (tool === 'circle') draft = { kind: 'circle', c: p, r: 0, color };
		else draft = { kind: 'angle', a: p, b: p, c: null, color };
	}

	function drawMove(e: PointerEvent) {
		const p = () => toPoint(e);
		if (pendingAngle?.c) {
			pendingAngle = { ...pendingAngle, c: p() };
			return;
		}
		if (!draft) return;
		if (draft.kind === 'free') draft = { ...draft, pts: [...draft.pts, p()] };
		else if (draft.kind === 'circle') {
			const q = p();
			draft = { ...draft, r: Math.hypot(q.x - draft.c.x, q.y - draft.c.y) };
		} else draft = { ...draft, b: p() };
	}

	function drawUp() {
		if (pendingAngle?.c) {
			shapes = [...shapes, pendingAngle];
			pendingAngle = null;
			return;
		}
		if (!draft) return;
		const d = draft;
		draft = null;
		const tiny = 6 * unit;
		if (
			(d.kind === 'line' || d.kind === 'arrow') &&
			Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < tiny
		)
			return;
		if (d.kind === 'circle' && d.r < tiny) return;
		if (d.kind === 'free' && d.pts.length < 2) return;
		if (d.kind === 'angle') {
			if (Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < tiny) return;
			pendingAngle = d;
			return;
		}
		shapes = [...shapes, d];
	}

	function undo() {
		if (pendingAngle) pendingAngle = null;
		else shapes = shapes.slice(0, -1);
	}

	function clearAll() {
		shapes = [];
		pendingAngle = null;
		draft = null;
	}

	function pickTool(t: Tool) {
		pendingAngle = null;
		tool = tool === t ? null : t;
	}

	function arrowHead(a: P, b: P) {
		const len = 16 * unit;
		const ang = Math.atan2(b.y - a.y, b.x - a.x);
		const p1 = { x: b.x - len * Math.cos(ang - 0.45), y: b.y - len * Math.sin(ang - 0.45) };
		const p2 = { x: b.x - len * Math.cos(ang + 0.45), y: b.y - len * Math.sin(ang + 0.45) };
		return `${b.x},${b.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`;
	}

	const path = (pts: P[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');

	// ---------------------------------------------------------------------------------
	// Anzeige-Helfer, Tastatur, Aufräumen
	// ---------------------------------------------------------------------------------
	const sec = (t: number) => `${t < 0 ? '−' : ''}${Math.abs(t).toFixed(3)}`;
	const fraction = $derived(duration ? current / duration : 0);
	const decodedFraction = $derived(
		status === 'ready' ? 1 : duration && frameCount ? Math.min(1, decodeProgress) : 0
	);

	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
		if (e.key === 'ArrowRight') step(e.shiftKey ? 10 : 1);
		else if (e.key === 'ArrowLeft') step(e.shiftKey ? -10 : -1);
		else if (e.key === ' ') togglePlay();
		else if (e.key === 'z' && (e.metaKey || e.ctrlKey)) undo();
		else if (e.key === 'Escape') tool = null;
		else return;
		e.preventDefault();
	}

	onMount(() => {
		void load();
		const ro = new ResizeObserver(() => {
			if (!stage) return;
			stageW = stage.clientWidth;
			stageH = stage.clientHeight;
		});
		if (stage) ro.observe(stage);
		// iOS: Scrollen, Zurückwischen und Zoomen in der Analyse komplett unterbinden,
		// sonst bricht ein Zeichenstrich nach kurzer Bewegung ab
		const block = (e: TouchEvent) => {
			if (e.cancelable) e.preventDefault();
		};
		root?.addEventListener('touchmove', block, { passive: false });
		// Aufräumen nur im Browser (onDestroy liefe auch auf dem Server)
		return () => {
			ro.disconnect();
			root?.removeEventListener('touchmove', block);
			destroyed = true;
			unsubscribe();
			cancelAnimationFrame(raf);
			cancelAnimationFrame(flingRaf);
			for (const b of bitmaps.values()) if ('close' in b) b.close();
		};
	});
</script>

<svelte:window onkeydown={onKey} />

<div
	bind:this={root}
	class="fixed inset-0 z-50 touch-none overflow-hidden overscroll-none bg-black text-white select-none"
>
	<!-- Bühne -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		bind:this={stage}
		class="absolute inset-0"
		onpointerdowncapture={gestureDown}
		onpointermovecapture={gestureMove}
		onpointerupcapture={gestureUp}
		onpointercancelcapture={gestureUp}
		onclickcapture={onClickCapture}
		onwheel={onWheel}
	>
		<div
			class="absolute origin-top-left"
			style="left: {rect.left}px; top: {rect.top}px; width: {rect.width}px; height: {rect.height}px; transform: translate({panX}px, {panY}px) scale({zoom});"
		>
			<video
				bind:this={video}
				src="{src}#t=0.001"
				{poster}
				preload="metadata"
				class="absolute inset-0 size-full {mode === 'video' ? '' : 'invisible'}"
				playsinline
				muted
				onloadedmetadata={onMeta}
				onseeked={onSeeked}
				onended={() => pause()}
			></video>
			<canvas
				bind:this={canvas}
				class="absolute inset-0 size-full {mode === 'frames' ? '' : 'invisible'}"
			></canvas>

			<!-- Zeichnungen -->
			<svg
				class="pointer-events-none absolute inset-0 size-full"
				viewBox="0 0 {natW || 9} {natH || 16}"
				preserveAspectRatio="none"
			>
				{#each draft ? [...shapes, draft] : pendingAngle ? [...shapes, pendingAngle] : shapes as s, i (i)}
					<g
						stroke={s.color}
						fill="none"
						stroke-width="3"
						stroke-linecap="round"
						stroke-linejoin="round"
						style="filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.6))"
					>
						{#if s.kind === 'line'}
							<line
								x1={s.a.x}
								y1={s.a.y}
								x2={s.b.x}
								y2={s.b.y}
								vector-effect="non-scaling-stroke"
							/>
						{:else if s.kind === 'arrow'}
							<line
								x1={s.a.x}
								y1={s.a.y}
								x2={s.b.x}
								y2={s.b.y}
								vector-effect="non-scaling-stroke"
							/>
							<polygon points={arrowHead(s.a, s.b)} fill={s.color} stroke="none" />
						{:else if s.kind === 'free'}
							<path d={path(s.pts)} vector-effect="non-scaling-stroke" />
						{:else if s.kind === 'circle'}
							<circle cx={s.c.x} cy={s.c.y} r={s.r} vector-effect="non-scaling-stroke" />
						{:else if s.kind === 'angle'}
							<path
								d={path(s.c ? [s.a, s.b, s.c] : [s.a, s.b])}
								vector-effect="non-scaling-stroke"
							/>
							<circle cx={s.b.x} cy={s.b.y} r={4 * unit} fill={s.color} stroke="none" />
							{#if s.c}
								<text
									x={s.b.x + 12 * unit}
									y={s.b.y - 12 * unit}
									font-size={18 * unit}
									font-weight="800"
									fill={s.color}
									stroke="rgb(0 0 0 / 0.7)"
									stroke-width={4 * unit}
									paint-order="stroke"
								>
									{Math.round(angleAt(s.a, s.b, s.c))}°
								</text>
							{/if}
						{/if}
					</g>
				{/each}
			</svg>
			<!-- Eingabeebene zum Zeichnen -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				bind:this={overlay}
				data-draw-layer
				class="absolute inset-0 touch-none {tool ? 'cursor-crosshair' : 'pointer-events-none'}"
				onpointerdown={drawDown}
				onpointermove={drawMove}
				onpointerup={drawUp}
				onpointercancel={drawUp}
			></div>
		</div>

		<!-- Antippen = Abspielen/Pause (nur ohne Zeichenwerkzeug) -->
		{#if !tool}
			<button
				type="button"
				class="absolute inset-x-0 top-20 bottom-56"
				aria-label={playing ? 'Pause' : 'Abspielen'}
				onclick={togglePlay}
			></button>
		{/if}
	</div>

	<!-- Kopfzeile -->
	<div
		class="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 bg-gradient-to-b from-black/70 via-black/25 to-transparent px-2 pt-safe pb-10"
	>
		<a
			href={closeHref}
			class="pointer-events-auto mt-2 grid size-11 shrink-0 place-items-center rounded-full bg-black/35 backdrop-blur-md"
			aria-label="Analyse schließen"
		>
			<X class="size-5" />
		</a>
		<div class="min-w-0 flex-1 pt-2.5">
			<p class="truncate leading-tight font-extrabold">{title}</p>
			<p class="truncate text-xs text-white/70">{subtitle}</p>
		</div>
		{#if status === 'loading' || status === 'decoding'}
			<span
				class="mt-3.5 mr-1 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-white/80 backdrop-blur-md"
			>
				{status === 'loading'
					? `Lädt ${Math.round(loadProgress * 100)} %`
					: `Bilder ${Math.round(decodeProgress * 100)} %`}
			</span>
		{/if}
	</div>

	<!-- Zoom: Stufe anzeigen, antippen = zurück auf 1× -->
	{#if zoom > 1.02}
		<button
			type="button"
			class="absolute top-[calc(env(safe-area-inset-top)+4.5rem)] right-3 rounded-full bg-black/55 px-3 py-1.5 text-sm font-bold shadow-lg ring-1 ring-white/15 backdrop-blur-md"
			aria-label="Zoom zurücksetzen"
			onclick={resetZoom}
		>
			{zoom.toFixed(1).replace('.', ',')}× · zurück
		</button>
	{/if}

	<!-- Stoppuhr -->
	{#if timerStart !== null}
		<button
			type="button"
			class="absolute top-[calc(env(safe-area-inset-top)+4.5rem)] left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-black/45 px-4 py-2 shadow-lg ring-1 ring-white/10 backdrop-blur-md"
			aria-label="Stoppuhr entfernen"
			onclick={() => (timerStart = null)}
		>
			<Timer class="size-5 text-accent" />
			<span class="time text-3xl font-extrabold tabular-nums">{sec(elapsed)}</span>
		</button>
	{/if}

	<!-- Werkzeuge rechts -->
	<div
		class="absolute top-1/2 right-2 flex -translate-y-[60%] flex-col items-center gap-1 rounded-full bg-black/35 p-1.5 ring-1 ring-white/10 backdrop-blur-md"
	>
		{#each TOOLS as t (t.key)}
			{@const Icon = t.icon}
			<button
				type="button"
				class="grid size-10 place-items-center rounded-full transition {tool === t.key
					? 'bg-white text-black'
					: 'text-white/90 hover:bg-white/10'}"
				aria-label={t.label}
				aria-pressed={tool === t.key}
				onclick={() => pickTool(t.key)}
			>
				<Icon class="size-5" />
			</button>
		{/each}
		<span class="my-1 h-px w-6 bg-white/20"></span>
		<button
			type="button"
			class="grid size-10 place-items-center rounded-full"
			aria-label="Farbe wechseln"
			onclick={() => (color = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length])}
		>
			<span class="size-5 rounded-full ring-2 ring-white/80" style="background-color: {color}"
			></span>
		</button>
		<button
			type="button"
			class="grid size-10 place-items-center rounded-full transition {timerStart !== null
				? 'bg-accent text-accent-contrast'
				: 'text-white/90 hover:bg-white/10'}"
			aria-label="Stoppuhr ab hier"
			aria-pressed={timerStart !== null}
			onclick={toggleTimer}
		>
			<Timer class="size-5" />
		</button>
		<button
			type="button"
			class="grid size-10 place-items-center rounded-full text-white/90 transition hover:bg-white/10 disabled:opacity-30"
			aria-label="Rückgängig"
			disabled={!shapes.length && !pendingAngle}
			onclick={undo}
		>
			<Undo2 class="size-5" />
		</button>
		<button
			type="button"
			class="grid size-10 place-items-center rounded-full text-white/90 transition hover:bg-white/10 disabled:opacity-30"
			aria-label="Alles löschen"
			disabled={!shapes.length && !pendingAngle}
			onclick={clearAll}
		>
			<Trash2 class="size-5" />
		</button>
	</div>

	{#if pendingAngle && !pendingAngle.c}
		<p
			class="pointer-events-none absolute top-[calc(env(safe-area-inset-top)+9.5rem)] left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold whitespace-nowrap backdrop-blur-md"
		>
			Tippe den dritten Punkt für den Winkel
		</p>
	{/if}

	<!-- Unten: Fortschritt, Drehrad, Steuerung – ohne Kasten, weich ins Video ausgeblendet -->
	<div
		class="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-16 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
	>
		<!-- Fortschritt mit Zeitblase -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="pointer-events-auto relative h-9 touch-none"
			onpointerdown={(e) => {
				pause();
				barDrag = true;
				(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
				barTo(e);
			}}
			onpointermove={(e) => barDrag && barTo(e)}
			onpointerup={() => (barDrag = false)}
			onpointercancel={() => (barDrag = false)}
		>
			<div class="absolute inset-x-0 bottom-2 h-1 rounded-full bg-white/20">
				<div
					class="absolute inset-y-0 left-0 rounded-full bg-white/25"
					style="width: {decodedFraction * 100}%"
				></div>
				<div
					class="absolute inset-y-0 left-0 rounded-full bg-accent"
					style="width: {fraction * 100}%"
				></div>
			</div>
			<span
				class="time absolute bottom-4 -translate-x-1/2 rounded-full bg-accent px-2.5 py-0.5 text-sm font-bold text-accent-contrast shadow-lg"
				style="left: clamp(2rem, {fraction * 100}%, calc(100% - 2rem))"
			>
				{sec(current)}
			</span>
		</div>

		<!-- Drehrad: ziehen = Bild für Bild -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="pointer-events-auto relative h-14 cursor-ew-resize touch-none overflow-hidden"
			style="mask-image: linear-gradient(to right, transparent, black 18%, black 82%, transparent); -webkit-mask-image: linear-gradient(to right, transparent, black 18%, black 82%, transparent);"
			onpointerdown={jogDown}
			onpointermove={jogMove}
			onpointerup={jogUp}
			onpointercancel={jogUp}
		>
			<div
				class="absolute inset-y-0 left-0 flex items-center"
				style="transform: translateX({tickShift}px); gap: {TICK_GAP - 2}px;"
			>
				{#each TICKS as i (i)}
					<span
						class="w-0.5 shrink-0 rounded-full {jogActive ? 'bg-white' : 'bg-white/75'}"
						style="height: {i % 5 === 0 ? 36 : 22}px"
					></span>
				{/each}
			</div>
			<span
				class="absolute top-1 bottom-1 left-1/2 w-1 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_12px] shadow-accent"
			></span>
		</div>

		<!-- Steuerung -->
		<div class="pointer-events-auto flex items-center justify-between gap-2">
			<button
				type="button"
				class="time min-h-10 min-w-14 rounded-full bg-white/10 px-3 text-sm font-bold backdrop-blur-md"
				aria-label="Geschwindigkeit"
				onclick={cycleSpeed}
			>
				{speed}×
			</button>
			<div class="flex items-center gap-3">
				<button
					type="button"
					class="grid size-11 place-items-center rounded-full bg-white/10 backdrop-blur-md"
					aria-label="Ein Bild zurück"
					onclick={() => step(-1)}
				>
					<ChevronLeft class="size-6" />
				</button>
				<button
					type="button"
					class="grid size-14 place-items-center rounded-full bg-white text-black shadow-xl"
					aria-label={playing ? 'Pause' : 'Abspielen'}
					onclick={togglePlay}
				>
					{#if playing}<Pause class="size-6" fill="currentColor" />{:else}<Play
							class="ml-0.5 size-6"
							fill="currentColor"
						/>{/if}
				</button>
				<button
					type="button"
					class="grid size-11 place-items-center rounded-full bg-white/10 backdrop-blur-md"
					aria-label="Ein Bild vor"
					onclick={() => step(1)}
				>
					<ChevronRight class="size-6" />
				</button>
			</div>
			<span class="time min-w-14 text-right text-xs text-white/70 tabular-nums">
				{#if status === 'ready' && shownIndex >= 0 && mode === 'frames'}
					Bild {shownIndex + 1}
				{:else if status === 'video-only'}
					Video
				{/if}
			</span>
		</div>
		{#if status === 'error'}
			<p class="text-center text-sm text-red-300">{errorText}</p>
		{/if}
	</div>
</div>
