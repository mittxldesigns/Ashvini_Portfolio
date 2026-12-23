import { Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";

import Home from "./componenets/Home.jsx";
import NotFound from "./componenets/NotFound.jsx";
import { About, Admin, Editorial, Portfolio, ProjectDetail, Sketches, SketchLoaderPreview } from "./routes.js";
import SeoHead from "./componenets/SeoHead.jsx";
import { notifyRouteCommit } from "./lib/viewTransition.js";
import { isSketchLoaderPreview } from "./lib/sketchPreloader.js";

// Fires once the DOM for a new location has committed; view transitions
// wait on it before capturing the new page.
function RouteCommitSignal() {
  const location = useLocation();
  useLayoutEffect(() => {
    notifyRouteCommit();
  }, [location.key]);
  return null;
}

// Route changes animate through the View Transitions API
// (src/lib/viewTransition.js); pages carry their own entrance motion as a
// fallback where it's unsupported.
function RoutedContent() {
  const location = useLocation();
  const pageRef = useRef(null);
  const [previewFinishedKey, setPreviewFinishedKey] = useState(null);
  const preview = !location.pathname.startsWith("/admin") && isSketchLoaderPreview(location.search);
  const showingPreview = preview && previewFinishedKey !== location.key;
  const startPreview = useCallback(() => setPreviewFinishedKey(null), []);
  const finishPreview = useCallback(() => setPreviewFinishedKey(location.key), [location.key]);

  return (
    <Suspense fallback={null}>
      <SeoHead />
      <div ref={pageRef} style={{ display: "contents" }} inert={showingPreview} aria-hidden={showingPreview || undefined}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/portfolio" element={<Portfolio />} />
        <Route path="/portfolio/:id" element={<ProjectDetail />} />
        <Route path="/about" element={<About />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/editorial" element={<Editorial />} />
        <Route path="/sketches" element={<Sketches key={preview ? "preview" : "normal"} loaderPreview={preview} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </div>
      {preview && <SketchLoaderPreview key={location.key} pageRef={pageRef} onStart={startPreview} onDone={finishPreview} />}
      <RouteCommitSignal />
    </Suspense>
  );
}

function App() {
  return (
    <BrowserRouter>
      <RoutedContent />
    </BrowserRouter>
  );
}

export default App;
