import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogOverlay,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";

import {
  Play,
  Pause,
  Flag,
  Save,
  Upload,
  Webcam,
  Video as VideoIcon,
  Square,
  Wand2,
  Sparkles,
  Trash2,
  Scissors,
  RefreshCcw
} from "lucide-react";

// --- helpers -----------------------------------------------------------------
const GOLD = "#FFC733";
const MARK_COLORS = [
  "#FF5733",
  "#33FF57",
  "#3357FF",
  "#FF33A1",
  "#33FFF6",
  "#8D33FF",
  "#FF3380",
  "#33FF96",
  "#FF8C33",
  "#3385FF",
  "#FF33C4",
  "#33FFA5",
  "#A633FF",
  "#FF3357",
  "#33FFD7",
  "#FFEE33",
  "#6933FF",
  "#FF3366",
];

function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds * 1000) % 1000);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

// --- main component ----------------------------------------------------------
export default function VideoEditorApp() {
  const [stage, setStage] = useState("landing");

  // config mirrors your YAML-driven options
  const [method, setMethod] = useState("part");
  const [sampleStride, setSampleStride] = useState(1);
  const [faceSwap, setFaceSwap] = useState(false);
  const [frameInterp, setFrameInterp] = useState(true);
  const [numInterpFrames, setNumInterpFrames] = useState(4);

  const [videoFile, setVideoFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [duration, setDuration] = useState(0);

  // editor state
  const videoRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [marks, setMarks] = useState([]);
  const [selectedMarkIds, setSelectedMarkIds] = useState([]);

  // insert clip (uploaded or recorded) + trim selection
  const [insertFile, setInsertFile] = useState(null);
  const [insertUrl, setInsertUrl] = useState(null);
  const [trimOpen, setTrimOpen] = useState(false);
  const [trimSel, setTrimSel] = useState({ start: 0, end: 0 });

  // recording
  const [recOpen, setRecOpen] = useState(false);
  const [recStream, setRecStream] = useState(null);
  const recVideoRef = useRef(null);
  const [recMediaRecorder, setRecMediaRecorder] = useState(null);
  const recChunks = useRef([]);

  // derived
  const canGenerate = useMemo(() => {
    if (!videoFile) return false;
    if (method === "part") {
      return selectedMarkIds.length === 2 && !!insertFile;
    }
    return !!insertFile;
  }, [videoFile, method, selectedMarkIds.length, insertFile]);

  const clearAllMarks = () => {
    setMarks([]);
    setSelectedMarkIds([]);
  };

  // landing upload handler
  function onUploadMain(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setVideoFile(f);
    setVideoUrl(url);
    setStage("editor");
    const params = new URLSearchParams(window.location.search);
    params.set("view", "editor");
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

  // method coupling like Tkinter UI
  useEffect(() => {
    if (method === "part") {
      setSampleStride(1);
      setFaceSwap(false);
    } else {
      setSampleStride(2);
      setFaceSwap(true);
    }
  }, [method]);

  // video listeners
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onLoaded = () => setDuration(v.duration || 0);
    const onTime = () => setCurrentTime(v.currentTime || 0);
    v.addEventListener("loadedmetadata", onLoaded);
    v.addEventListener("timeupdate", onTime);
    return () => {
      v.removeEventListener("loadedmetadata", onLoaded);
      v.removeEventListener("timeupdate", onTime);
    };
  }, [videoUrl]);

  // play/pause toggle
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play();
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const seek = (t) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.min(Math.max(0, t), duration);
  };

  // marks
  const addMark = () => {
    const color = MARK_COLORS[marks.length % MARK_COLORS.length];
    setMarks((m) => [...m, { id: crypto.randomUUID(), time: currentTime, color }]);
  };

  const removeMark = (id) => {
    setMarks((m) => m.filter((x) => x.id !== id));
    setSelectedMarkIds((s) => s.filter((x) => x !== id));
  };

  const toggleSelectMark = (id) => {
    setSelectedMarkIds((s) => {
      const exists = s.includes(id);
      if (exists) return s.filter((x) => x !== id);
      if (s.length >= 2) return [s[1], id];
      return [...s, id];
    });
  };

  // insert video upload
  function onUploadInsert(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setInsertFile(f);
    setInsertUrl(url);
    setTrimSel({ start: 0, end: 0 });
    setTrimOpen(true);
  }

  // recording handlers
  const openRecorder = async () => {
    setRecOpen(true);
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    setRecStream(stream);
    if (recVideoRef.current) recVideoRef.current.srcObject = stream;
  };

  const startRecording = () => {
    if (!recStream) return;
    recChunks.current = [];
    const mr = new MediaRecorder(recStream, { mimeType: "video/webm;codecs=vp8" });
    setRecMediaRecorder(mr);
    mr.ondataavailable = (e) => {
      if (e.data.size > 0) recChunks.current.push(e.data);
    };
    mr.onstop = () => {
      const blob = new Blob(recChunks.current, { type: "video/webm" });
      const f = new File([blob], `recorded-${Date.now()}.webm`, { type: blob.type });
      const url = URL.createObjectURL(blob);
      setInsertFile(f);
      setInsertUrl(url);
      setTrimSel({ start: 0, end: 0 });
      setTrimOpen(true);
    };
    mr.start();
  };

  const stopRecording = () => {
    recMediaRecorder?.stop();
  };

  const closeRecorder = () => {
    setRecOpen(false);
    recMediaRecorder?.stop();
    recStream?.getTracks().forEach((t) => t.stop());
    setRecMediaRecorder(null);
    setRecStream(null);
  };

  // generate -> call backend placeholders
  async function onGenerate() {
    if (!videoFile || !insertFile) return;

    let range = {};
    if (method === "part" && selectedMarkIds.length === 2) {
      const selected = selectedMarkIds
        .map((id) => marks.find((m) => m.id === id))
        .filter(Boolean)
        .sort((a, b) => a.time - b.time);
      const m1 = selected[0];
      const m2 = selected[1];
      if (m1 && m2) range = { startSec: m1.time, endSec: m2.time };
    }

    const fd = new FormData();
    fd.append("video", videoFile);
    fd.append("insert", insertFile);
    fd.append("method", method);
    fd.append("sample_stride", String(sampleStride));
    fd.append("face_swap", String(faceSwap));
    fd.append("frame_interpolation", String(frameInterp));
    fd.append("num_frame", String(numInterpFrames));
    if (range.startSec != null) fd.append("start_sec", String(range.startSec));
    if (range.endSec != null) fd.append("end_sec", String(range.endSec));
    fd.append("trim_start", String(trimSel.start || 0));
    fd.append("trim_end", String(trimSel.end || 0));

    const resp = await fetch("/api/process/controlnext", { method: "POST", body: fd });
    if (!resp.ok) {
      alert("Processing failed. Check server logs.");
      return;
    }
    const data = await resp.json();
    if (data.outputUrl) {
      window.open(data.outputUrl, "_blank");
    }
  }

  useEffect(() => {
    if (stage === "editor") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.title = "Editing – Video";
      document.body.classList.add("editor-open");
    } else {
      document.title = "Video Editing Interface";
      document.body.classList.remove("editor-open");
    }
    // cleanup on unmount: reset body class & title
    return () => {
      document.body.classList.remove("editor-open");
      document.title = "Video Editing Interface";
    };
  }, [stage]);

  const onNew = () => {
    try {
      if (videoRef.current) videoRef.current.pause?.();
    } catch { }

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (insertUrl) URL.revokeObjectURL(insertUrl);

    setVideoFile(null);
    setVideoUrl(null);
    setDuration(0);
    setIsPlaying(false);
    setCurrentTime(0);
    setMarks([]);
    setSelectedMarkIds([]);
    setInsertFile(null);
    setInsertUrl(null);
    setTrimSel({ start: 0, end: 0 });
    setTrimOpen(false);

    setStage("landing");
    const params = new URLSearchParams(window.location.search);
    params.delete("view");
    window.history.replaceState(null, "", `?${params.toString()}`);
  };


  return (
    <TooltipProvider>
      <div className="app">
        <div className="app-inner">
          <header className="app-header">
            <div className="app-hero">
              {/* <h1 className="app-title">Video Editing Interface</h1> */}
            </div>
          </header>

          {/* <hr className="app-sep" /> */}

          {stage === "landing" ? (
            <LandingHero onUploadMain={onUploadMain} />
          ) : (
            <EditorStep
              videoUrl={videoUrl}
              videoRef={videoRef}
              isPlaying={isPlaying}
              setIsPlaying={setIsPlaying}
              togglePlay={togglePlay}
              duration={duration}
              currentTime={currentTime}
              setCurrentTime={setCurrentTime}
              seek={seek}
              marks={marks}
              addMark={addMark}
              removeMark={removeMark}
              selectedMarkIds={selectedMarkIds}
              toggleSelectMark={toggleSelectMark}
              onUploadInsert={onUploadInsert}
              trimOpen={trimOpen}
              setTrimOpen={setTrimOpen}
              insertUrl={insertUrl}
              trimSel={trimSel}
              setTrimSel={setTrimSel}
              recOpen={recOpen}
              openRecorder={openRecorder}
              closeRecorder={closeRecorder}
              recVideoRef={recVideoRef}
              startRecording={startRecording}
              stopRecording={stopRecording}
              canGenerate={canGenerate}
              onGenerate={onGenerate}
              method={method}
              clearAllMarks={clearAllMarks}
              onNew={onNew}
            />
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

// --- Landing ---------------------------------------------------------------
function LandingHero({ onUploadMain }) {
  const fileRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    onUploadMain({ target: { files: [f] } });
  };

  return (
    <div className="upload">
      <div
        className={`upload-card ${isDragging ? "is-dragging" : ""}`}
        role="button"
        tabIndex={0}
        aria-label="Upload video"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") fileRef.current?.click();
        }}
        onClick={() => fileRef.current?.click()}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="upload-dashed" />

        <div className="upload-icon">
          <Upload className="upload-icon-svg" />
        </div>

        <h2 className="upload-title">Drag & drop your video here</h2>
        <p className="upload-sub">or click the button below</p>

        <div className="upload-actions">
          <Button
            size="lg"
            className="upload-btn"
            onClick={() => fileRef.current?.click()}
          >
            Upload video
          </Button>
          <span className="upload-types">MP4, WebM, MOV</span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          onChange={onUploadMain}
          className="upload-input"
        />

        <div className="upload-glow" />
      </div>
    </div>
  );
}

// --- Editor -----------------------------------------------------------------
function EditorStep(props) {
  const {
    videoUrl, videoRef, isPlaying, togglePlay, duration, currentTime, setCurrentTime, seek,
    marks, addMark, removeMark, selectedMarkIds, toggleSelectMark,
    onUploadInsert, trimOpen, setTrimOpen, insertUrl, trimSel, setTrimSel,
    recOpen, openRecorder, closeRecorder, recVideoRef, startRecording, stopRecording,
    canGenerate, onGenerate, onNew, method,
  } = props;

  const [markWarnOpen, setMarkWarnOpen] = useState(false);
  const insertInputRef = useRef(null);
  const onInsertClick = () => {
    if (selectedMarkIds.length !== 2) {
      setMarkWarnOpen(true);
      return;
    }
    insertInputRef.current?.click();
  };

  return (
    <div>
      {/* video area only */}
      <div className="editor-left">
        <div className="player-shell">
          <div className="player-frame">
            {videoUrl ? (
              <>
                <video
                  ref={videoRef}
                  src={videoUrl || undefined}
                  className="player-video"
                  onClick={togglePlay}
                  playsInline
                  disablePictureInPicture
                  controlsList="noplaybackrate nodownload noremoteplayback nofullscreen"
                />
                <button
                  className="player-hud"
                  onClick={togglePlay}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  title={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                  <span className="hud-label">{isPlaying ? "Pause" : "Play"}</span>
                </button>
              </>
            ) : (
              <div className="player-empty">Upload a video to begin</div>
            )}
          </div>

          {/* meta (timecode + slider + actions) */}
          <div className="player-meta">
            <div className="timecode">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>

            <div className="range-wrap">
              <input
                type="range"
                min={0}
                max={Math.max(0, duration)}
                step={0.01}
                value={currentTime}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setCurrentTime(t);
                  seek(t);
                }}
                className="player-range"
                style={{ '--fill': `${duration ? (currentTime / duration) * 100 : 0}%` }}
              />
              <div className="player-marks">
                {marks.map((m) => {
                  const selected = selectedMarkIds.includes(m.id);
                  return (
                    <span
                      key={m.id}
                      className="player-mark"
                      style={{
                        left: `${(m.time / Math.max(duration || 0.0001, 0.0001)) * 100}%`,
                        background: m.color || '#9ccfff',
                        boxShadow: selected
                          ? `0 0 0 2px ${m.color || '#9ccfff'}55`
                          : '0 0 0 1px rgba(0,0,0,.25)',
                      }}
                      onClick={(e) => {
                        if (e.shiftKey || e.altKey) removeMark(m.id);
                        else toggleSelectMark(m.id);
                      }}
                      onContextMenu={(e) => { e.preventDefault(); removeMark(m.id); }}
                      title={`${formatTime(m.time)} — ${selected ? "Selected (Shift/Alt to remove)" : "Click to select, Shift/Alt to remove"
                        }`}
                      data-active={selected ? "1" : "0"}
                    />
                  );
                })}
              </div>


            </div>

            <div className="marks-list">
              {marks.map((m, idx) => (
                <div key={m.id} className="mark-chip" style={{ "--pill-color": m.color }}>
                  <button
                    className={`chip-body ${selectedMarkIds.includes(m.id) ? "is-active" : ""}`}
                    onClick={() => toggleSelectMark(m.id)}
                    title="Click to select. Double-click to remove."
                    onDoubleClick={() => removeMark(m.id)}
                  >
                    <span className="chip-dot" />
                    <span className="chip-text">Flag{idx + 1} — {formatTime(m.time)}</span>
                  </button>
                  <button
                    className="chip-remove"
                    aria-label="Remove mark"
                    title="Remove"
                    onClick={() => removeMark(m.id)}
                  >
                    ×
                  </button>
                </div>
              ))}

              {marks.length > 0 && (
                <button
                  className="mark-clear"
                  onClick={props.clearAllMarks}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {/* unified toolbar */}
          <div className="player-toolbar">
            <Button onClick={addMark} className="btn-neutral btn-sm">
              <Flag className="icon-sm" />
              Mark
            </Button>

            <input
              ref={insertInputRef}
              type="file"
              accept="video/*"
              onChange={onUploadInsert}
              className="sr-file"
            />

            <button
              className="btn-neutral btn-sm"
              onClick={onInsertClick}
              type="button"
            >
              <VideoIcon className="icon-sm" />
              insert
            </button>

            <Button className="btn-outline btn-sm" onClick={openRecorder}>
              <Webcam className="icon-sm" />
              Record
            </Button>

            <div className="spacer" />

            <Button onClick={onGenerate} disabled={!props.canGenerate} className="btn-primary btn-sm">
              Save
            </Button>
            <button type="button" onClick={onNew} className="btn-new btn-sm">
              New
            </button>
          </div>
        </div>
      </div>

      <Dialog open={markWarnOpen} onOpenChange={setMarkWarnOpen}>
        <DialogContent className="modal-content">
          <DialogHeader>
            <DialogTitle>Two marks required</DialogTitle>
            <DialogDescription>
              You need to select exactly two marks on the timeline before inserting a clip.
              Click on two positions to create marks, then try again.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="justify-end">
            <Button className="btn-primary btn-sm" onClick={() => setMarkWarnOpen(false)}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Trim modal */}
      <InsertClipModal
        open={trimOpen}
        onOpenChange={setTrimOpen}
        videoUrl={insertUrl}
        selection={trimSel}
        setSelection={setTrimSel}
      />

      {/* Recorder modal */}
      <Dialog
        open={recOpen}
        onOpenChange={(o) => { if (!o) closeRecorder(); }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Recording preview</DialogTitle>
            <DialogDescription>Press start, act, then stop. We’ll open the trim tool right after.</DialogDescription>
          </DialogHeader>
          <div className="rounded-xl overflow-hidden bg-black">
            <video ref={recVideoRef} autoPlay playsInline className="w-full max-h-[70vh]" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Button onClick={startRecording}>
              <Play className="w-4 mr-2" />
              Start
            </Button>
            <Button variant="destructive" onClick={stopRecording}>
              <Square className="w-4 mr-2" />
              Stop
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );

}

function InsertClipModal({ open, onOpenChange, videoUrl, selection, setSelection }) {
  const vref = React.useRef(null);
  const [localIsPlaying, setLocalIsPlaying] = React.useState(false);
  const [localDuration, setLocalDuration] = React.useState(0);
  const [localTime, setLocalTime] = React.useState(0);
  const [marks, setMarks] = React.useState([]);
  const [selectedIds, setSelectedIds] = React.useState([]);
  const [cutStart, setCutStart] = React.useState(null);
  const [cutEnd, setCutEnd] = React.useState(null);
  const hasCut = cutStart != null && cutEnd != null;

  const togglePlayModal = () => {
    const v = vref.current;
    if (!v) return;
    if (v.paused) {
      v.play();
      setLocalIsPlaying(true);
    } else {
      v.pause();
      setLocalIsPlaying(false);
    }
  };

  const resetCut = () => {
    setCutStart(null);
    setCutEnd(null);

    setSelectedIds([]);
    setMarks([]);

    if (vref.current) vref.current.currentTime = 0;
    setLocalTime(0);
  };


  React.useEffect(() => {
    if (!open && vref.current) {
      try { vref.current.pause(); } catch { }
      setLocalIsPlaying(false);
    }
  }, [open]);

  React.useEffect(() => {
    setLocalTime(0);
    setMarks([]);
    setSelectedIds([]);
    setCutStart(null);
    setCutEnd(null);
  }, [videoUrl, open]);

  React.useEffect(() => {
    const v = vref.current;
    if (!v) return;
    const onTime = () => {
      const t = v.currentTime || 0;

      if (hasCut) {
        if (t < cutStart) v.currentTime = cutStart;
        else if (t > cutEnd) v.currentTime = cutStart;
        else setLocalTime(t);
      } else {
        setLocalTime(t);
      }
    };
    v.addEventListener("timeupdate", onTime);
    return () => v.removeEventListener("timeupdate", onTime);
  }, [open, hasCut, cutStart, cutEnd]);

  const addMark = () => {
    if (!isFinite(localTime)) return;
    const id = crypto.randomUUID();
    const palette = MARK_COLORS ?? [
      "#FF5733", "#33FF57", "#3357FF", "#FF33A1", "#33FFF6", "#8D33FF",
      "#FF3380", "#33FF96", "#FF8C33", "#3385FF", "#FF33C4", "#33FFA5",
      "#A633FF", "#FF3357", "#33FFD7", "#FFEE33", "#6933FF", "#FF3366",
    ];
    const color = palette[marks.length % palette.length];
    setMarks((m) => [...m, { id, time: localTime, color }]);
    setSelectedIds((s) => (s.length >= 2 ? [s[1], id] : [...s, id]));
  };

  const togglePick = (id) => {
    setSelectedIds((s) => {
      const exists = s.includes(id);
      if (exists) return s.filter((x) => x !== id);
      if (s.length >= 2) return [s[1], id];
      return [...s, id];
    });
  };

  const removeMark = (id) => {
    setMarks((m) => m.filter((x) => x.id !== id));
    setSelectedIds((s) => s.filter((x) => x !== id));
  };

  const cutBetweenTwo = () => {
    if (selectedIds.length !== 2) return;
    const [a, b] = selectedIds
      .map((id) => marks.find((m) => m.id === id))
      .filter(Boolean)
      .sort((x, y) => x.time - y.time);
    if (!a || !b) return;

    setCutStart(a.time);
    setCutEnd(b.time);

    if (vref.current) vref.current.currentTime = a.time;
  };

  const onSave = () => {
    if (hasCut) {
      setSelection({ start: cutStart, end: cutEnd });
    } else {
      const hasStart = selection?.start || selection?.start === 0;
      const hasEnd = selection?.end || selection?.end === 0;
      if (!hasStart || !hasEnd) {
        if (selectedIds.length === 2) {
          const [a, b] = selectedIds
            .map((id) => marks.find((m) => m.id === id))
            .filter(Boolean)
            .sort((x, y) => x.time - y.time);
          if (a && b) setSelection({ start: a.time, end: b.time });
        }
      }
    }
    onOpenChange(false);
  };

  const sliderBg = React.useMemo(() => {
    const track = "rgba(255,255,255,0.12)";
    const sel = "#4f9ef7";
    if (!localDuration || localDuration <= 0) return track;

    if (hasCut) {
      const leftPct = (cutStart / localDuration) * 100;
      const midPct = ((cutEnd - cutStart) / localDuration) * 100;
      return `
        linear-gradient(${track},${track}) 0 0 / ${leftPct}% 100% no-repeat,
        linear-gradient(${sel},${sel}) 0 0 / ${midPct}% 100% no-repeat,
        linear-gradient(${track},${track}) right 0 / ${100 - leftPct - midPct}% 100% no-repeat
      `;
    } else {
      const fill = localDuration ? (localTime / localDuration) * 100 : 0;
      return `linear-gradient(${sel},${sel}) 0 0 / ${fill}% 100% no-repeat, ${track}`;
    }
  }, [hasCut, cutStart, cutEnd, localTime, localDuration]);

  const handleRangeChange = (e) => {
    const t = Number(e.target.value);
    if (hasCut) {
      const clamped = Math.min(Math.max(t, cutStart), cutEnd);
      setLocalTime(clamped);
      if (vref.current) vref.current.currentTime = clamped;
    } else {
      setLocalTime(t);
      if (vref.current) vref.current.currentTime = t;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogOverlay className="modal-overlay" />
      <DialogContent
        className="modal-content insert-modal"
        style={{
          position: "fixed",
          top: "50%", left: "50%",
          transform: "translate(-50%, -50%)",
          zIndex: 1000,
          width: "min(90vw, 720px)"
        }}
      >
        <div
          className="player-frame modal-frame"
        >
          {videoUrl ? (
            <>
              <video
                ref={vref}
                src={videoUrl}
                className="player-video"
                onClick={togglePlayModal}
                playsInline
                disablePictureInPicture
                controlsList="noplaybackrate nodownload noremoteplayback nofullscreen"
                onLoadedMetadata={(e) => setLocalDuration((e.target && e.target.duration) || 0)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  display: "block",
                  background: "#000",
                }}
              />

              {hasCut && localDuration > 0 && (
                <>
                  <div className="dim-left" style={{ width: `${(cutStart / localDuration) * 100}%` }} />
                  <div className="dim-right" style={{ width: `${(1 - cutEnd / localDuration) * 100}%` }} />
                </>
              )}

              <button
                className="player-hud"
                onClick={togglePlayModal}
                aria-label={localIsPlaying ? "Pause" : "Play"}
                title={localIsPlaying ? "Pause" : "Play"}
              >
                {localIsPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                <span className="hud-label">{localIsPlaying ? "Pause" : "Play"}</span>
              </button>
            </>
          ) : (
            <div style={{ aspectRatio: "16/9", display: "grid", placeItems: "center", color: "#fff8" }}>
              No insert clip
            </div>
          )}
        </div>

        <div className="player-meta">
          <div className="timecode">
            {formatTime(localTime)} / {formatTime(localDuration)}
          </div>

          <div style={{ position: "relative" }}>
            <input
              type="range"
              min={0}
              max={Math.max(0, localDuration)}
              step={0.01}
              value={localTime}
              onChange={handleRangeChange}
              className="mini-range"
              style={{ background: sliderBg }}
            />
            <div style={{ pointerEvents: "none", position: "absolute", left: 0, right: 0, top: 0, height: 8 }}>
              {marks.map((m) => (
                <span
                  key={m.id}
                  style={{
                    pointerEvents: "auto",
                    position: "absolute",
                    top: -2,
                    width: 2, height: 12,
                    borderRadius: 2,
                    transform: "translateX(-1px)",
                    left: `${(m.time / Math.max(localDuration || 0.0001, 0.0001)) * 100}%`,
                    background: m.color,
                    boxShadow: selectedIds.includes(m.id)
                      ? `0 0 0 2px ${m.color}55`
                      : "0 0 0 1px rgba(0,0,0,.25)"
                  }}
                  title={formatTime(m.time)}
                  onClick={() => togglePick(m.id)}
                  onContextMenu={(e) => { e.preventDefault(); removeMark(m.id); }}
                  data-active={selectedIds.includes(m.id) ? "1" : "0"}
                />
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            {marks.map((m, idx) => (
              <div key={m.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 999,
                  overflow: "hidden"
                }}>
                <button
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 10px",
                    border: 0, background: selectedIds.includes(m.id) ? "rgba(156,207,255,0.13)" : "transparent",
                    color: "#eaf2ff", cursor: "pointer"
                  }}
                  onClick={() => togglePick(m.id)}
                  onDoubleClick={() => removeMark(m.id)}
                  title="Click to select. Double-click to remove."
                  type="button"
                >
                  <span style={{
                    width: 10, height: 10, borderRadius: 999, background: m.color,
                    boxShadow: "0 0 0 1px rgba(0,0,0,.25) inset"
                  }} />
                  <span style={{ fontSize: 12.5, lineHeight: 1 }}>Mark {idx + 1} — {formatTime(m.time)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeMark(m.id)}
                  aria-label="Remove"
                  style={{
                    border: 0, background: "transparent", color: "rgba(234,242,255,0.8)",
                    padding: "6px 10px", fontSize: 14, cursor: "pointer",
                    borderLeft: "1px solid rgba(255,255,255,0.06)"
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
          <button className="btn-neutral btn-sm" type="button" onClick={addMark}>
            <Flag className="icon-sm" />
            Mark
          </button>
          <button
            className="btn-danger-outline btn-sm"
            type="button"
            onClick={cutBetweenTwo}
            disabled={selectedIds.length !== 2}
            title={selectedIds.length !== 2 ? "Select two marks to cut" : "Cut between marks"}
          >
            <Scissors className="icon-sm" />
            Cut
          </button>

          <button
            className="btn-success-outline btn-sm"
            type="button"
            onClick={resetCut}
            disabled={!(cutStart != null && cutEnd != null)}
            title="Reset cut"
          >
            <RefreshCcw className="icon-sm" />
            Reset
          </button>

          <div style={{ flex: 1 }} />
          <button className="btn-primary btn-sm" type="button" onClick={onSave}>Save</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}



// --- Trim dialog ------------------------------------------------------------
function TrimDialog({ open, onOpenChange, videoUrl, selection, setSelection }) {
  const [localDuration, setLocalDuration] = useState(0);
  const [localTime, setLocalTime] = useState(0);
  const vref = useRef(null);

  useEffect(() => {
    setLocalTime(0);
  }, [videoUrl]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Trim insert clip</DialogTitle>
          <DialogDescription>Place two handles or type start/end times. Server will do the actual cut.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-xl overflow-hidden bg-black">
            {videoUrl ? (
              <video
                ref={vref}
                src={videoUrl || undefined}
                className="w-full"
                controls
                onLoadedMetadata={(e) => setLocalDuration((e.target && e.target.duration) || 0)}
              />
            ) : (
              <div className="aspect-video grid place-items-center text-white/60">No clip</div>
            )}
          </div>

          <div>
            <input
              type="range"
              min={0}
              max={Math.max(0, localDuration)}
              step={0.01}
              value={localTime}
              onChange={(e) => setLocalTime(Number(e.target.value))}
              className="w-full"
            />
            <div className="flex items-center justify-between text-sm opacity-70">
              <span>{formatTime(localTime)}</span>
              <span>{formatTime(localDuration)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Start</Label>
              <Input
                value={selection.start.toFixed(2)}
                onChange={(e) => setSelection({ ...selection, start: Number(e.target.value) })}
              />
              <Button variant="outline" onClick={() => setSelection({ ...selection, start: localTime })}>
                <Flag className="w-4 mr-2" />
                Set from playhead
              </Button>
            </div>
            <div className="space-y-1">
              <Label>End</Label>
              <Input
                value={selection.end.toFixed(2)}
                onChange={(e) => setSelection({ ...selection, end: Number(e.target.value) })}
              />
              <Button variant="outline" onClick={() => setSelection({ ...selection, end: localTime })}>
                <Flag className="w-4 mr-2" />
                Set from playhead
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button onClick={() => onOpenChange(false)}>
              <Save className="w-4 mr-2" />
              Save selection
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
