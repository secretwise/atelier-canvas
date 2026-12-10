package api

import (
	"encoding/json"
	"fmt"
	"html"
	"math"
	"net/http"
	"strings"

	"atelier-canvas/internal/models"
)

func (h *Handler) PublicEmbed(w http.ResponseWriter, r *http.Request, roomID string) {
	rm, err := h.store.GetRoom(roomID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "room not found")
		return
	}
	if rm.Settings.HasPassword || !rm.Settings.AllowGuests {
		writeErr(w, http.StatusForbidden, "room is private")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":    rm.ID,
		"title": rm.Title,
		"nodes": rm.Nodes,
		"edges": rm.Edges,
	})
}

func renderSVG(rm *models.Room) string {
	minX, minY := 0.0, 0.0
	maxX, maxY := 900.0, 600.0
	if len(rm.Nodes) > 0 {
		minX, minY = rm.Nodes[0].X, rm.Nodes[0].Y
		maxX, maxY = rm.Nodes[0].X+rm.Nodes[0].Width, rm.Nodes[0].Y+rm.Nodes[0].Height
		for _, n := range rm.Nodes {
			minX = math.Min(minX, n.X)
			minY = math.Min(minY, n.Y)
			maxX = math.Max(maxX, n.X+n.Width)
			maxY = math.Max(maxY, n.Y+n.Height)
		}
	}
	pad := 48.0
	vx := minX - pad
	vy := minY - pad
	vw := math.Max(400, (maxX-minX)+pad*2)
	vh := math.Max(300, (maxY-minY)+pad*2)

	nodeMap := make(map[string]models.CanvasNode, len(rm.Nodes))
	for _, n := range rm.Nodes {
		nodeMap[n.ID] = n
	}

	var b strings.Builder
	fmt.Fprintf(&b, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="%.0f %.0f %.0f %.0f" style="background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,sans-serif">`, vx, vy, vw, vh)
	b.WriteString(`<defs><marker id="arr" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0,8 3,0 6" fill="#007AFF"/></marker></defs>`)

	for _, e := range rm.Edges {
		from, ok1 := nodeMap[e.FromNode]
		to, ok2 := nodeMap[e.ToNode]
		if !ok1 || !ok2 {
			continue
		}
		x1 := from.X + from.Width
		y1 := from.Y + from.Height/2
		x2 := to.X
		y2 := to.Y + to.Height/2
		dx := math.Abs(x2-x1) * 0.5
		color := e.Color
		if color == "" {
			color = "#007AFF"
		}
		fmt.Fprintf(&b, `<path d="M %.1f %.1f C %.1f %.1f, %.1f %.1f, %.1f %.1f" fill="none" stroke="%s" stroke-width="2" stroke-opacity="0.7" marker-end="url(#arr)"/>`, x1, y1, x1+dx, y1, x2-dx, y2, x2, y2, html.EscapeString(color))
	}

	for _, n := range rm.Nodes {
		color := n.Color
		if color == "" {
			color = "#007AFF"
		}
		if n.Type == "group" {
			fmt.Fprintf(&b, `<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="16" fill="rgba(0,0,0,0.03)" stroke="rgba(0,0,0,0.18)" stroke-dasharray="6 4" stroke-width="1.5"/>`, n.X, n.Y, n.Width, n.Height)
			fmt.Fprintf(&b, `<text x="%.1f" y="%.1f" font-size="12" font-weight="600" fill="#6e6e73">%s</text>`, n.X+14, n.Y+22, html.EscapeString(n.Label))
			continue
		}
		fmt.Fprintf(&b, `<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="16" fill="#ffffff" stroke="rgba(0,0,0,0.08)" stroke-width="1"/>`, n.X, n.Y, n.Width, n.Height)
		fmt.Fprintf(&b, `<rect x="%.1f" y="%.1f" width="32" height="4" rx="2" fill="%s"/>`, n.X+16, n.Y+14, html.EscapeString(color))
		content := n.Text
		if content == "" {
			content = n.Label
		}
		if content == "" {
			content = n.URL
		}
		lines := strings.Split(content, "\n")
		for i, line := range lines {
			if i >= 6 {
				break
			}
			clean := strings.TrimPrefix(strings.TrimPrefix(line, "# "), "## ")
			fmt.Fprintf(&b, `<text x="%.1f" y="%.1f" font-size="12" fill="#1d1d1f">%s</text>`, n.X+16, n.Y+36+float64(i)*18, html.EscapeString(clean))
		}
	}
	b.WriteString(`</svg>`)
	return b.String()
}

func renderStandaloneHTML(rm *models.Room) string {
	data, _ := json.Marshal(map[string]any{
		"title": rm.Title,
		"nodes": rm.Nodes,
		"edges": rm.Edges,
	})
	safeTitle := html.EscapeString(rm.Title)
	return fmt.Sprintf(`<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>%s — Atelier Canvas</title>
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%%;overflow:hidden;background:#f5f5f7;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,sans-serif}
#board{width:100vw;height:100vh;position:relative;cursor:grab;background-image:radial-gradient(rgba(0,0,0,.14) 1.25px,transparent 1.25px);background-size:24px 24px}
#stage{position:absolute;transform-origin:0 0}
.card{position:absolute;background:#fff;border:1px solid rgba(0,0,0,.08);border-radius:16px;padding:16px;box-shadow:0 10px 30px rgba(0,0,0,.06);font-size:12px;line-height:1.5;overflow:auto}
.group{position:absolute;background:rgba(0,0,0,.025);border:2px dashed rgba(0,0,0,.15);border-radius:16px;padding:10px 14px;font-size:12px;font-weight:600;color:#6e6e73}
.bar{width:32px;height:4px;border-radius:99px;margin-bottom:10px}
.badge{position:fixed;top:16px;left:16px;background:rgba(255,255,255,.78);backdrop-filter:blur(20px);border:1px solid rgba(0,0,0,.08);border-radius:99px;padding:8px 16px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.08)}
</style>
</head>
<body>
<div class="badge">%s</div>
<div id="board"><div id="stage"><svg id="edges" style="overflow:visible" width="1" height="1"></svg></div></div>
<script>
const data=%s;
const board=document.getElementById("board"),stage=document.getElementById("stage"),svg=document.getElementById("edges");
let vx=60,vy=60,zoom=1,drag=null;
function render(){stage.style.transform="translate("+vx+"px,"+vy+"px) scale("+zoom+")";board.style.backgroundPosition=vx+"px "+vy+"px";board.style.backgroundSize=(24*zoom)+"px "+(24*zoom)+"px"}
const map=new Map();
for(const n of data.nodes||[]){
  map.set(n.id,n);
  const el=document.createElement("div");
  el.className=n.type==="group"?"group":"card";
  el.style.left=n.x+"px";el.style.top=n.y+"px";el.style.width=n.width+"px";el.style.height=n.height+"px";
  if(n.type==="group"){el.textContent=n.label||"Группа"}
  else{
    const bar=document.createElement("div");bar.className="bar";bar.style.background=n.color||"#007AFF";el.appendChild(bar);
    const txt=document.createElement("div");txt.style.whiteSpace="pre-wrap";txt.textContent=n.text||n.url||n.label||"";el.appendChild(txt);
  }
  stage.appendChild(el);
}
for(const e of data.edges||[]){
  const a=map.get(e.fromNode),b=map.get(e.toNode);if(!a||!b)continue;
  const x1=a.x+a.width,y1=a.y+a.height/2,x2=b.x,y2=b.y+b.height/2,dx=Math.abs(x2-x1)*.5;
  const p=document.createElementNS("http://www.w3.org/2000/svg","path");
  p.setAttribute("d","M "+x1+" "+y1+" C "+(x1+dx)+" "+y1+", "+(x2-dx)+" "+y2+", "+x2+" "+y2);
  p.setAttribute("fill","none");p.setAttribute("stroke",e.color||"#007AFF");p.setAttribute("stroke-width","2");p.setAttribute("stroke-opacity","0.65");
  svg.appendChild(p);
}
board.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,vx,vy}};
window.onpointermove=e=>{if(!drag)return;vx=drag.vx+(e.clientX-drag.x);vy=drag.vy+(e.clientY-drag.y);render()};
window.onpointerup=()=>{drag=null};
board.onwheel=e=>{e.preventDefault();if(e.ctrlKey||e.metaKey){zoom=Math.min(2.2,Math.max(.25,zoom*(e.deltaY<0?1.08:.92)))}else{vx-=e.deltaX;vy-=e.deltaY}render()},{passive:false};
render();
</script>
</body>
</html>`, safeTitle, safeTitle, string(data))
}
