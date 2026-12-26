/* Layered vector covers. Keep each stand of trees and star field in one path. */
(() => {
  "use strict";
  const repeat = (count, draw) => Array.from({length:count}, (_,i) => draw(i)).join("");
  const gradient = (id,colors) => `<linearGradient id="${id}" x2="0" y2="1">
    ${colors.map((color,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`).join("")}</linearGradient>`;
  function stars() {
    return repeat(3, group => `<path class="spark" fill="white" style="animation-delay:-${group*1.7}s"
      d="${repeat(70,i=>`M${(i*137+31*group)%1200} ${(71*i*i+79*group+i*23)%192}h${group*.6+1}v${group*.6+1}h-${group*.6+1}z`)}"/>`);
  }
  function pines(x,y,span,slope,height,count) {
    return repeat(count, i => {
      const noise = Math.abs(Math.sin((x + i*11)*73.13) * 92.523) % 1;
      const h = Math.round(height * (.24 + .74 * noise));
      const base = Math.round(y+slope*i/count);
      const n = Math.round(x+span*i/count);
      if (h < 28) return `M${n} ${base-h}l4 ${h+3}h-8Z`;
      const edge = [0.28,.46,.62,.78,.9,1].flatMap(v => {
        const w = Math.round(h*v*.2);
        const top = base - h + Math.round(h*v);
        return [[w,top],[Math.round(.48*w),top-3],[Math.round(.68*w),top+1],[Math.round(.32*w),top-Math.round(.55*w)]];
      });
      edge.push([2,base+6]);
      const right = edge.map(([dx,py]) => `L${n+dx} ${py}`).join("");
      const left = edge.reverse().map(([dx,py]) => `L${n-dx} ${py}`).join("");
      return `M${n} ${base-h}${right}${left}Z`;
    });
  }
  function horizon(peace) {
    const sky = peace ? ["var(--sky)","#ef9c9b","#ffd999"] : ["var(--sky)","#4243a5","#e997db"];
    return `<defs>
      ${gradient("sky",sky)}
      ${gradient("water",peace ? ["#f8c3a6","#578f8d","#12383c"] : ["#b997df","#5643b2","#171742"])}
      ${gradient("peak",peace ? ["#827294","#f8b593"] : ["#5d56b8","#bb84d1"])}
      <radialGradient id="halo">
        <stop stop-color="${peace?"#fff1c8":"#82c4ff"}" stop-opacity=".85"/>
        <stop offset="1" stop-color="${peace?"#ffcd95":"#75a7ff"}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="aurora" x2=".12" y2="1">
        <stop stop-color="#57ffef" stop-opacity="0"/><stop offset=".62" stop-color="#48dbe6" stop-opacity=".12"/>
        <stop offset=".96" stop-color="#67ffda" stop-opacity=".9"/><stop offset="1" stop-color="#44d9ee" stop-opacity=".2"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="255" fill="url(#sky)"/>
    ${peace ? `<circle cx="605" cy="155" r="205" fill="url(#halo)"/>
      <circle cx="605" cy="155" r="61" fill="#fff5c8"/>
      <g class="birds" fill="none" stroke="#674863" stroke-width="2.5" stroke-linecap="round">
        <path d="M715 81q8-2 14 6 4-11 13-12M764 59q5 1 11 5 5-9 13-8M748 100q6 0 11 5 2-7 11-9"/>
      </g>` : `${stars()}
      <g class="aurora">
        <path fill="url(#aurora)" d="M-50 -40H982C461 67 529 250 206 130Q67 87-50 150Z"/>
        <path fill="url(#aurora)" opacity=".55" d="M-130 -102H1200Q885-63 649 61T279 133T-130 144Z"/>
      </g>
      <circle cx="655" cy="97" r="114" fill="url(#halo)" opacity=".6"/>
      <path d="M670 65a35 35 0 1 0 17 51 31 31 0 0 1-17-51Z" fill="#fffae5"/>
      <path class="meteor" d="M956 21l-97 48 30-18Z" fill="white"/>`}
    <path class="haze" fill="#fff" opacity=".21" d="M290 159q44-8 84-5l21 3 114 4zM662 140l80-7q33-7 92 3l68 4zM520 179l121-8 22 4 41 3z"/>
    <path fill="url(#peak)" d="M0 164L149 92l127 55 35-5 80 37 89-58 48 39 45 14 16 15 37-3 17 7 110-53 77-46 127 72 110-76 133 52v127H0Z"/>
    ${peace ? `<path fill="#6c8c88" d="M0 160Q164 56 370 184T778 166Q967 49 1200 170V252H0Z"/>` :
      `<path fill="#f3cdfb" opacity=".78" d="M390 179l90-58-24 34 27-9 24 11-27-36 48 39-41-6-20 13-3-7zM755 138l75-44 66 37-60-21-19 18-21-2-29 17 12-15z"/>
       <path fill="#453391" opacity=".65" d="M480 121l48 39 45 14 16 15 34 12-121-37 23 3zM830 94l127 72-40 24-89-56 46 12z"/>`}
    <path fill="var(--ridge)" d="M0 104L87 77l42 12 96 53 24-8 154 71 52-5 118 36 83-14 129-42 96-45 33 10 119-68 89 21 78-46v208H0Z"/>
    <path fill="var(--wood)" d="M0 160l272 33 180 38 94 13H0ZM664 247l150-27 185-54 201-28v109Z
       ${pines(253,194,205,40,33,46)}${pines(801,224,210,-60,42,49)}"/>
    <rect y="244" width="1200" height="116" fill="url(#water)"/>
    <path fill="var(--wood)" opacity=".55" d="M0 244h552l-96 7 49 4-159 6-346 29ZM1200 244H659l101 6-38 4 169 6-34 4 343 33Z"/>
    <path class="ripples" fill="none" stroke="${peace?"#fff8cd":"#bdd8ff"}" stroke-width="2" stroke-linecap="round"
      d="${repeat(17,i=>`M${Math.round((peace?596:626)+Math.sin(i*8)*i*1.55)} ${245+i*4}h${Math.round(13+Math.abs(Math.cos(i))*i*3)}`)}"/>
    <path fill="none" stroke="#fff" opacity=".25" stroke-width="2" d="M420 267h112m191-5h130m-178 31h52m-227-8h58m-35 22h125m-278-35h107m83-17h13m67 9h12"/>
    <path fill="var(--island)" d="M0 172L260 194l101 35 64 16 46 26H0ZM794 274l48-21 150-65 208-22v108Z
      ${pines(160,168,250,81,101,32)}${pines(830,263,215,-95,94,32)}"/>
    <g transform="translate(374 229)">
      <path fill="#331f41" d="M0 31V4l18-14h44L78 3v31Z"/>
      <path fill="#a56874" d="M0 31V4l18-15L36 5v27Z"/>
      <path fill="#191b3e" d="M-6 7l24-23h45L83 6H35L18-10 0 7Zm55-22v-10h8v11Z"/>
      <path fill="#ffcd69" d="M10 10h6v9h-6zm9 0h6v9h-6zm25 0h7v10h-7zm12 0h7v10h-7z"/>
      <path class="smoke" fill="none" stroke="#fff" stroke-opacity=".46" stroke-linecap="round" stroke-width="4" d="M59-31q12-9 1-19t4-20"/>
      <path d="M11 45h56l-39 3 17 2-16 3 33 3-43 1 11-4z" fill="#ffd487" opacity=".72"/>
    </g>
    <path fill="var(--near)" d="M0 112L184 178l129 88 159 39 102 55H0ZM697 360l79-45 136-42 180-88 108-107v282Z
      ${pines(20,139,295,132,147,37)}${pines(213,234,157,63,92,16)}${pines(843,304,340,-149,149,43)}"/>
    ${peace ? blossoms() : ""}`;
  }

  function blossoms() {
    return `<path d="M0 0h139l62 18 98 18 29-8 43-27-29 31 96-15-130 29 89 22 23 23-26-16-107-22-70-11 60 43 33 8-29 1 24 20-40-26-45-21-43-32L0 22Z" fill="#422e45"/>
      ${repeat(7,i=>`<g transform="translate(${[188,275,337,405,305,245,432][i]} ${[30,50,27,73,100,81,19][i]})">
        ${repeat(12,j=>`<circle cx="${Math.round(Math.sin(j*4)*j*4)}" cy="${Math.round(Math.cos(j*2.7)*j*2)}" r="${j%5+5}" fill="${["#f092a7","#fdb8b7","#ffdbcf"][j%3]}"/>`)}</g>`)}
      ${repeat(8,i=>`<path class="petal" style="animation-delay:-${i*2.6}s" fill="#ffd2dc" d="M${302+i*39} ${41+i*7}q-11 5-4 14 8-5 4-14"/>`)}`;
  }

  function city() {
    function towers(back) {
      return repeat(32, i => {
        const height = Math.round(12+Math.abs(Math.cos(i*13.9))*(Math.abs(16-i)*10+41)+(back?44:0));
        const x = i*38+(back?-21:0);
        const neon = i%2 ? "#26faff" : "#fc67e4";
        return `<g transform="translate(${x} ${245-height})">
          <path fill="${back?"#4a317e":"#100f31"}" d="M0 0h39v${height}H0Z"/>
          <path stroke="${neon}" stroke-opacity=".65" fill="none" d="M1 2h30v${height/2}M9 0v-${(i%4)*6}"/>
          <path stroke="${neon}" opacity=".67" stroke-width="3" stroke-dasharray="4 5 2 5 8 6" d="${repeat(Math.floor(height/10)-1,j=>`M${4+(j%3)*3} ${j*10+8}h20`)}"/>
        </g>`;
      });
    }
    return `<defs>
      ${gradient("sky",["var(--sky)","#512689","#ff47bf"])}
      ${gradient("sun",["#ffed8a","#ff785a","#ff2dad"])}
      ${gradient("road",["#61157c","#180d39","#090d23"])}
      <clipPath id="bands"><path d="M494 43h220v89H494z${repeat(9,i=>`M494 ${135+i*13}h220v${11-i}H494Z`)}"/></clipPath>
    </defs>
    <rect width="1200" height="245" fill="url(#sky)"/>
    ${stars()}
    <circle cx="600" cy="150" r="99" fill="url(#sun)" clip-path="url(#bands)"/>
    <g opacity=".63">${towers(true)}</g>
    ${towers(false)}
    <rect y="245" width="1200" height="120" fill="url(#road)"/>
    <path fill="none" stroke="#7eeaff" opacity=".55" d="${repeat(29,i=>`M${520+i*6} 245L${(i-14)*102+600} 365`)}"/>
    <path class="grid-flight" fill="none" stroke="#ff54ec" stroke-width="1.8" d="${repeat(11,i=>`M0 ${245+1.5*i*i}h1200`)}"/>
    <path stroke="#44ffff" stroke-width="2" d="M0 245H1200"/>
    <path class="traffic" stroke="#ff77da" stroke-width="3" d="M250 213h151m6 0h6m-90 4h62"/>
    <path class="traffic reverse" stroke="#60fbff" stroke-width="3" d="M880 172h79m-100 5h83"/>`;
  }

  let current;
  function apply(theme) {
    if (current === theme) return;
    current = theme;
    const art = theme === "cyberpunk" ? city() : horizon(theme === "peaceful");
    document.querySelectorAll(".panorama").forEach((host,i) => {
      // SVG paint servers have document-wide IDs even when their parent is hidden.
      const content = art.replace(/(id="|url\(#)/g,"$1scene"+i+"-");
      host.innerHTML = `<svg viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice" focusable="false">${content}</svg>`;
    });
  }
  window.FlowScenery = {apply};
})();
