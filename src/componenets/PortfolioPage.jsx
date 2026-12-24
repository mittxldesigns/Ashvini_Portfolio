import { useSearchParams } from "react-router-dom";
import HeaderNav from "./HeaderNav.jsx";
import InfiniteDragGrid from "./InfiniteDragGrid.jsx";
import ProjectIndex from "./ProjectIndex.jsx";

export default function PortfolioPage() {
  const [params, setParams] = useSearchParams();
  const list = params.get("view") === "list";
  const show = (next) => setParams(next ? { view: "list" } : {}, { replace: true });
  return (
    <>
      <HeaderNav />
      {list ? <ProjectIndex /> : <InfiniteDragGrid />}
      <div className="view-toggle" role="group" aria-label="Layout">
        <button type="button" aria-pressed={!list} onClick={() => show(false)}>Explore</button>
        <button type="button" aria-pressed={list} onClick={() => show(true)}>List</button>
      </div>
    </>
  );
}
