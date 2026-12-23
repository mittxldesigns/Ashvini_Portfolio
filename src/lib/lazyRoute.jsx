import { lazy, useState } from "react";

// A route that loads on demand but renders at once when it has already been preloaded,
// so a landing page never flashes empty and in-app navigation never waits twice.
export function lazyRoute(load) {
  let loaded = null;
  let request = null;
  const preload = () => {
    request ??= load().then((component) => { loaded = component; return component; }).catch((error) => { request = null; throw error; });
    return request;
  };
  const Deferred = lazy(() => preload().then((component) => ({ default: component })));
  function Route(props) {
    // Chosen once per visit: swapping component types later would remount the page.
    const [Page] = useState(() => loaded ?? Deferred);
    return <Page {...props} />;
  }
  Route.preload = preload;
  return Route;
}
