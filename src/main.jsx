import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import ErrorBoundary from "./ErrorBoundary.jsx";
import VideoEditorApp from "./video_editing_interface.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <VideoEditorApp />
    </ErrorBoundary>
  </React.StrictMode>
);
