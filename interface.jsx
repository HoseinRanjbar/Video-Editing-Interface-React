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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Play,
  Pause,
  Flag,
  Scissors,
  Save,
  Redo2,
  Upload,
  Webcam,
  Video as VideoIcon,
  Square,
  Wand2,
  Sparkles,
  ChevronDown,
  Trash2,
  PencilLine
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
      // need exactly 2 selected marks and an insert clip
      return selectedMarkIds.length === 2 && !!insertFile;
    }
    // entire video: insert clip still used as guidance in your pipeline
    return !!insertFile;
  }, [videoFile, method, selectedMarkIds.length, insertFile]);

  // landing upload handler
  function onUploadMain(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    setVideoFile(f);
    setVideoUrl(url);
    setStage("editor");
  }

  // method coupling like Tkinter UI (Segment => stride=1 faceSwap=false, Full => stride=2 faceSwap=true)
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
      if (s.length >= 2) return [s[1], id]; // keep at most 2, drop oldest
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
    // open trim modal with full range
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

    // compute start/end from two selected marks (ascending)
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

    // Optionally first trim the insert clip on the server
    // const trimmed = await fetch("/api/trim", { method: "POST", body: FormData([...]) })

    // Then trigger your processing pipeline. This request schema mirrors your Python.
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

    // Placeholder fetch; implement on server to call ControlNeXt/FrameInterp/FaceSwap
    const resp = await fetch("/api/process/controlnext", { method: "POST", body: fd });
    if (!resp.ok) {
      alert("Processing failed. Check server logs.");
      return;
    }
    const data = await resp.json();
    // expect { outputUrl: string }
    if (data.outputUrl) {
      window.open(data.outputUrl, "_blank");
    }
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-gray-700 text-white">
        <div className="max-w-7xl mx-auto p-6">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#333739] grid place-items-center shadow" aria-label="logo">
                🪑
              </div>
              <h1 className="text-xl font-semibold">Video Editing Interface</h1>
            </div>
            <Badge className="bg-[#333739]">prototype</Badge>
          </header>

          <Separator className="my-4 opacity-30" />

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
            />
          )}
        </div>
      </div>
    </TooltipProvider>
  );
}

function LandingHero({ onUploadMain }) {
  const fileRef = useRef(null);

  return (
    <div className="min-h-[75vh] flex items-center justify-center">
      <div className="text-center">
        <button
          onClick={() => fileRef.current?.click()}
          className="px-8 py-4 rounded-lg bg-gray-800 text-white
                     border border-white/20 hover:bg-gray-750
                     focus:outline-none focus:ring-2 focus:ring-white/30
                     shadow-md text-lg"
        >
          Upload Video
        </button>

        {/* Hidden file input */}
        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          onChange={onUploadMain}
          className="hidden"
        />
      </div>
    </div>
  );
}



// --- Landing ---------------------------------------------------------------
function LandingStep(props) {
  const {
    method,
    setMethod,
    sampleStride,
    setSampleStride,
    faceSwap,
    setFaceSwap,
    frameInterp,
    setFrameInterp,
    numInterpFrames,
    setNumInterpFrames,
    onUploadMain,
  } = props;

  return (
    <div className="grid md:grid-cols-2 gap-6 items-start">
      <Card className="bg-[#333739] text-white border-0 shadow-xl rounded-2xl">
        <CardHeader>
          <CardTitle>Load video</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Input type="file" accept="video/*" onChange={onUploadMain} className="cursor-pointer" />
            <Button variant="secondary" className="bg-[#bebebe] text-black hover:opacity-90">
              <Upload className="mr-2 h-4 w-4" />
              Upload
            </Button>
          </div>
          <p className="text-sm text-white/70">
            Video will be resized server-side to multiples of 64 if required (to match your Python behaviour).
          </p>
        </CardContent>
      </Card>

      <Card className="bg-[#333739] text-white border-0 shadow-xl rounded-2xl">
        <CardHeader>
          <CardTitle>Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center gap-3">
            <Label className="min-w-24">Method</Label>
            <Tabs value={method} onValueChange={(v) => setMethod(v)}>
              <TabsList>
                <TabsTrigger value="part">Segment</TabsTrigger>
                <TabsTrigger value="entire">Full Video</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="flex items-center gap-3">
            <Label className="min-w-24">Sample stride</Label>
            <div className="flex items-center gap-3 w-full">
              <Slider value={[sampleStride]} min={1} max={12} step={1} onValueChange={(v) => setSampleStride(v[0])} className="w-full" />
              <Badge>{sampleStride}</Badge>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Wand2 className="w-4" />
              <Label>Face swap</Label>
            </div>
            <Switch checked={faceSwap} onCheckedChange={setFaceSwap} />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Sparkles className="w-4" />
              <Label>Frame interpolation</Label>
            </div>
            <Switch checked={frameInterp} onCheckedChange={setFrameInterp} />
          </div>

          {frameInterp && (
            <div className="flex items-center gap-3">
              <Label className="min-w-24">Interp frames</Label>
              <div className="flex items-center gap-3 w-full">
                <Slider
                  value={[numInterpFrames]}
                  min={2}
                  max={12}
                  step={1}
                  onValueChange={(v) => setNumInterpFrames(v[0])}
                  className="w-full"
                />
                <Badge>{numInterpFrames}</Badge>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// --- Editor -----------------------------------------------------------------
function EditorStep(props) {
  const {
    videoUrl,
    videoRef,
    isPlaying,
    togglePlay,
    duration,
    currentTime,
    setCurrentTime,
    seek,
    marks,
    addMark,
    removeMark,
    selectedMarkIds,
    toggleSelectMark,
    onUploadInsert,
    trimOpen,
    setTrimOpen,
    insertUrl,
    trimSel,
    setTrimSel,
    recOpen,
    openRecorder,
    closeRecorder,
    recVideoRef,
    startRecording,
    stopRecording,
    canGenerate,
    onGenerate,
    method,
  } = props;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6">
      {/* left: video + timeline */}
      <Card className="bg-[#333739] text-white border-0 rounded-2xl overflow-hidden shadow-xl">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Segment editor</CardTitle>
          <div className="text-sm opacity-70">
            {formatTime(currentTime)} / {formatTime(duration)}
          </div>
        </CardHeader>
        <CardContent>
          <div className="relative rounded-xl overflow-hidden border border-white/5">
            {videoUrl ? (
              <div className="relative">
                <video
                  ref={videoRef}
                  src={videoUrl || undefined}
                  className="w-full max-h-[60vh] bg-black"
                  onClick={togglePlay}
                  onLoadedMetadata={() => {
                    /* duration handled in parent */
                  }}
                />
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  className="absolute bottom-4 left-4 backdrop-blur bg-black/40 rounded-full px-4 py-2 flex items-center gap-2"
                  onClick={togglePlay}
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4" />
                      Play
                    </>
                  )}
                </motion.button>
              </div>
            ) : (
              <div className="aspect-video grid place-items-center text-white/60">Upload a video to begin</div>
            )}
          </div>

          {/* timeline */}
          <div className="mt-5">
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
              className="w-full"
            />

            {/* marks overlay */}
            <div className="relative h-6">
              {marks.map((m) => (
                <div
                  key={m.id}
                  className="absolute top-1/2 -translate-y-1/2 w-0.5 h-5"
                  style={{
                    left: `${(m.time / Math.max(duration, 0.0001)) * 100}%`,
                    background: selectedMarkIds.includes(m.id) ? GOLD : m.color,
                  }}
                />
              ))}
            </div>

            <div className="flex items-center gap-3 mt-3">
              <Button onClick={addMark} variant="secondary" className="bg-[#bebebe] text-black">
                <Flag className="w-4 mr-2" />
                Mark
              </Button>
              <div className="text-sm opacity-70">
                Frame and FPS aren’t reliable in browsers; we pass seconds to the backend which maps to frames.
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* right: sidebar */}
      <div className="space-y-6">
        <Card className="bg-[#333739] text-white border-0 rounded-2xl">
          <CardHeader>
            <CardTitle>Marks</CardTitle>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-64 pr-2">
              <div className="space-y-2">
                {marks.length === 0 && <div className="text-sm text-white/60">No marks yet.</div>}
                {marks.map((m, idx) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 bg-black/20">
                    <button
                      className={`text-sm font-medium text-left ${
                        selectedMarkIds.includes(m.id) ? "bg-black/30" : ""
                      } rounded-md px-2 py-1`}
                      style={{ color: m.color }}
                      onClick={() => toggleSelectMark(m.id)}
                    >
                      Flag{idx + 1} — {formatTime(m.time)}
                    </button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button size="icon" variant="ghost" onClick={() => removeMark(m.id)}>
                          <Trash2 className="w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Remove</TooltipContent>
                    </Tooltip>
                  </div>
                ))}
              </div>
            </ScrollArea>
            <div className="text-xs text-white/60 mt-2">Select up to two marks; the second selection replaces the oldest.</div>
          </CardContent>
        </Card>

        <Card className="bg-[#333739] text-white border-0 rounded-2xl">
          <CardHeader>
            <CardTitle>Insert clip</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3">
              <Input type="file" accept="video/*" onChange={onUploadInsert} />
              <Button variant="secondary" className="bg-[#bebebe] text-black">
                <VideoIcon className="w-4 mr-2" />
                Upload
              </Button>
            </div>
            <div className="flex items-center gap-3">
              <Button onClick={openRecorder} variant="outline" className="w-full">
                <Webcam className="w-4 mr-2" />
                Record
              </Button>
            </div>
            <Separator className="my-2 opacity-30" />
            <Button className="w-full" disabled={!props.canGenerate} onClick={onGenerate}>
              Generate
            </Button>
            {!props.canGenerate && (
              <div className="text-xs text-white/60 mt-2">
                {method === "part" ? "Need 2 marks and an insert clip." : "Upload/record an insert clip to proceed."}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Trim modal */}
      <TrimDialog
        open={trimOpen}
        onOpenChange={setTrimOpen}
        videoUrl={insertUrl}
        selection={trimSel}
        setSelection={setTrimSel}
      />

      {/* Recorder modal */}
      <Dialog
        open={recOpen}
        onOpenChange={(o) => {
          if (!o) closeRecorder();
        }}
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
