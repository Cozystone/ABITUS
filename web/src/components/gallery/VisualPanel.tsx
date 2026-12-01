const images=["olivetti","barbican","wave","ryoanji","mondrian","fallingwater"];
export function editorialCover(seed:string) {
  const hash=Array.from(seed).reduce((n,c)=>(31*n+c.charCodeAt(0))>>>0,0);
  return "/samples/"+images[hash%images.length]+".thumb.webp";
}
export function VisualPanel({seed,children}:{seed:string;children?:React.ReactNode}) {
  return <div className="relative isolate grid min-h-48 place-items-center overflow-hidden rounded-xl bg-surface-2 p-5">
    <img src={editorialCover(seed)} alt="" aria-hidden className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-35 blur-sm"/>
    {children}
  </div>;
}
