(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const classColors = new Map([
    ['Birds', '#4b78dc'],
    ['Mammals', '#d77548'],
    ['Small Mammals', '#8472db'],
    ['Marine Mammals', '#20a79c'],
    ['Marine Reptiles', '#3096bd'],
    ['Terrestrial Reptile or Amphibian', '#78a74b'],
    ['Fish', '#9b6046'],
    ['Insects', '#d6a238'],
    ['Rare, Endangered, Dangerous', '#d65c78'],
    ['Class unconfirmed', '#8a96ac'],
    ['Unknown', '#8292ab']
  ]);
  const classColor = name => classColors.get(name) || '#8292ab';
  const abbreviations = {
    ACC:'Animal Care Centers of NYC',
    DEC:'New York State Department of Environmental Conservation',
    DOA:'Dead on arrival',
    PEP:'Parks Enforcement Patrol',
    ESU:'Emergency Service Unit'
  };
  window.writeMapLabel = function(element,label){
    element.textContent=label;
    for(const [term,meaning] of Object.entries(abbreviations)){
      if(!new RegExp('(?:^|[^A-Za-z])'+term+'(?:$|[^A-Za-z])').test(label))continue;
      const help=add('details','abbreviation-help',null,element);
      const icon=add('summary','','ⓘ',help);
      icon.setAttribute('aria-label','What '+term+' means');
      icon.title=meaning;
      add('span','abbreviation-definition',meaning,help);
    }
  };
  const fields = {
    species_description:'Species', animal_class:'Animal class', of_animals:'Animals attended to', animal_condition:'Animal condition',
    final_ranger_action:'Final ranger action', date_and_time_of_ranger:'Ranger response', date_and_time_of_initial:'Initial call',
    property:'Property', location:'Reported location', borough:'Borough', age:'Age', species_status:'Species status',
    call_source:'Call source', duration_of_response:'Response duration', _311sr_number:'311 request number', pep_response:'PEP response',
    animal_monitored:'Animal monitored', rehabilitator:'Rehabilitator', hours_spent_monitoring:'Hours spent monitoring',
    police_response:'Police response', esu_response:'ESU response', acc_intake_number:'ACC intake number'
  };
  // Local equirectangular projection, with equal horizontal and vertical scales at NYC latitude.
  const project = ([lon,lat]) => [(lon+74)*7585,(40.75-lat)*10000];
  const center = project([-73.94,40.691]);
  const locCache = new WeakMap();
  let host, svg, scene, labels, markers, info, scale, zoomIn, zoomOut, legend;
  let width=1,height=1, factor=1, zoom=1, cx=center[0],cy=center[1], active, index=0, pinned=false;
  let groups=[], sites=[], markerScale=0, observer, drag, lastFocus, suppressFocus=false, viewportFrame=0;
  const svgEl = (name,attrs={},parent) => {
    const el=document.createElementNS(NS,name);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
    if(parent) parent.append(el);
    return el;
  };
  const add=(tag,cls,value,parent)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(value!==null)el.textContent=value;
    if(parent)parent.append(el);
    return el;
  };
  function btn(parent,caption,hint,click) {
    const b=add('button','',caption,parent); b.type='button'; b.title=hint; b.setAttribute('aria-label',hint); b.onclick=click; return b;
  }
  function pathD(rings,closed=true) {
    return rings.map(ring=>ring.length?'M'+ring.map(p=>project(p).map(x=>Math.round(x*5)/5).join(',')).join('L')+(closed?'Z':''):'').join('');
  }
  function areas(list,cls){
    // Keep each feature's inner rings together so holes remain water.
    for(const obj of list||[])svgEl('path',{d:pathD(obj.paths),class:cls,'fill-rule':'evenodd'},scene);
  }
  const placeNames=[
    ['NEW JERSEY',-74.195,40.765,'region'],['LONG ISLAND',-73.56,40.766,'region'],
    ['Jersey City',-74.072,40.734,'city'],['Newark',-74.172,40.736,'city'],['Bayonne',-74.114,40.669,'city'],
    ['Yonkers',-73.888,40.93,'city'],['Long Beach',-73.661,40.586,'city'],
    ['THE BRONX',-73.861,40.863,'boro'],['QUEENS',-73.815,40.714,'boro'],['BROOKLYN',-73.938,40.627,'boro'],
    ['MANHATTAN',-73.972,40.799,'boro'],['STATEN ISLAND',-74.146,40.578,'boro'],
    ['Upper Bay',-74.058,40.647,'water'],['Lower Bay',-74.037,40.537,'water'],['Jamaica Bay',-73.838,40.598,'water'],
    ['Long Island Sound',-73.77,40.85,'water'],['Hudson River',-74.009,40.768,'water'],
    ['Central Park',-73.965,40.781,'park'],['Prospect Park',-73.968,40.659,'park'],['Flushing Meadows',-73.844,40.742,'park'],
    ['Pelham Bay Park',-73.807,40.867,'park'],['Forest Park',-73.851,40.702,'park'],['Marine Park',-73.92,40.598,'park'],
    ['Van Cortlandt Park',-73.885,40.899,'park'],['Freshkills Park',-74.185,40.579,'park']
  ];
  function classTotals(records) {
    const totals = new Map();
    for (const {row} of records) {
      const label = row.animal_class || 'Unknown';
      const count = Number(row.of_animals) || 0;
      totals.set(label, (totals.get(label) || 0) + count);
    }
    return totals;
  }
  function symbol(parent, totals, radius) {
    const singleClass = totals.size === 1;
    const fill = singleClass ? classColor(totals.keys().next().value) : '#566c8c';
    svgEl('circle', {r:radius, fill, stroke:'#fff', 'stroke-width':1.3}, parent);
    if (singleClass) return;

    // A cluster ring shows each represented class. Its center is the animal total.
    const circumference = 2 * Math.PI * (radius - 1.8);
    const total = [...totals.values()].reduce((sum, count) => sum + Math.max(1,count),0);
    let offset = 0;
    for (const [label,count] of totals) {
      const length = circumference * Math.max(1,count) / total;
      svgEl('circle', {
        r:radius-1.8, fill:'none', stroke:classColor(label), 'stroke-width':2.6,
        transform:'rotate(-90)', 'stroke-dasharray':length+' '+(circumference-length),
        'stroke-dashoffset':-offset
      }, parent);
      offset += length;
    }
  }
  function showLegend(rows) {
    legend.replaceChildren();
    if (!rows.length) return;
    add('strong','','Animal class',legend);
    const labels = [...new Set(rows.map(row=>row.animal_class || 'Unknown'))].sort();
    for (const label of labels) {
      const item=add('span','',null,legend);
      const icon=svgEl('svg',{viewBox:'-7 -7 14 14',width:14,height:14,'aria-hidden':true},item);
      symbol(icon,new Map([[label,1]]),5);
      item.append(document.createTextNode(label));
    }
  }
  function setup(){
    host=document.querySelector('#map'); host.replaceChildren();host.classList.add('range-map');
    svg=svgEl('svg',{class:'range-canvas',role:'group','aria-label':'Interactive map of NYC ranger responses. Use arrow keys to pan and plus or minus to zoom.',tabindex:0},host);
    scene=svgEl('g',{},svg);
    areas(GEO.context,'range-context');areas(GEO.boroughs,'range-land');areas(GEO.parks,'range-park');
    if(GEO.roads?.length)svgEl('path',{class:'range-roads',d:pathD(GEO.roads,false)},scene);
    labels=svgEl('g',{'pointer-events':'none','aria-hidden':true},scene);
    markers=svgEl('g',{},scene);
    const controls=add('div','range-controls',null,host);
    const compass=add('div','range-compass',null,controls);compass.title='North up';
    compass.innerHTML='<b>N</b><svg viewBox="0 0 16 18" aria-hidden="true"><path d="M8 1 14 17 8 13Z" fill="#97a7aa"/><path d="M8 1 2 17 8 13Z" fill="#263d44"/></svg>';
    const nav=add('div','range-zoom',null,controls);
    zoomIn=btn(nav,'+','Zoom in',()=>zoomBy(1.65));zoomOut=btn(nav,'−','Zoom out',()=>zoomBy(1/1.65));
    const home=btn(nav,'','Fit all five boroughs',()=>reset());
    home.innerHTML='<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
    legend=add('div','range-legend',null);
    host.after(legend);
    scale=add('span','range-scale','',host);
    info=add('section','range-info',null,host);info.hidden=true;info.setAttribute('aria-label','Mapped response details');
    host.addEventListener('keydown',e=>{if(e.key==='Escape'){hide(true);return;}if(e.target!==svg)return;
      if(['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();cx+=({'ArrowRight':1,'ArrowLeft':-1}[e.key]||0)*60*factor;cy+=({'ArrowUp':-1,'ArrowDown':1}[e.key]||0)*60*factor;paint();}
      if(e.key==='+'||e.key==='=')zoomBy(1.65);if(e.key==='-')zoomBy(1/1.65);
    });
    svg.addEventListener('wheel',e=>{if(!e.ctrlKey && !e.metaKey)return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.013),e.clientX,e.clientY);},{passive:false});
    svg.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('.range-marker'))return;
      drag={x:e.clientX,y:e.clientY,cx,cy,id:e.pointerId};svg.setPointerCapture(e.pointerId);svg.classList.add('dragging');hide();
    });
    svg.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;cx=drag.cx-(e.clientX-drag.x)*factor;cy=drag.cy-(e.clientY-drag.y)*factor;paint();});
    function stop(){drag=null;svg.classList.remove('dragging');}
    svg.addEventListener('pointerup',stop);svg.addEventListener('pointercancel',stop);
    observer=new ResizeObserver(()=>paint());observer.observe(host);
  }
  function zoomBy(ratio,x,y){
    const next=Math.max(1,Math.min(40,zoom*ratio));
    if(x!=null){const box=svg.getBoundingClientRect();const delta=factor*(1-zoom/next);cx+=(x-box.left-width/2)*delta;cy+=(y-box.top-height/2)*delta;}
    zoom=next;paint();
  }
  function reset(){if(!host)return;zoom=1;[cx,cy]=center;hide();paint();}
  window.resetMapView=reset;
  function paint(){
    width=Math.max(1,host.clientWidth);height=Math.max(1,host.clientHeight);
    factor=Math.max(4650/width,5180/height)/zoom;
    cx=Math.max(-2400,Math.min(3350,cx));cy=Math.max(-2100,Math.min(3030,cy));
    svg.setAttribute('viewBox',[cx-width*factor/2,cy-height*factor/2,width*factor,height*factor].join(' '));
    if(markerScale!==factor){markerScale=factor;renderMarkers();}
    for(const g of groups)g.el.setAttribute('transform','translate('+g.xy.join(' ')+') scale('+factor+')');
    labels.replaceChildren();
    for(const [name,lon,lat,type] of placeNames){
      if(type==='park'&&zoom<2.1)continue;
      const [x,y]=project([lon,lat]);const el=svgEl('text',{x,y,class:'range-label '+type,'font-size':(type==='boro'?11:type==='water'?13:11)*factor,'stroke-width':2.4*factor,'letter-spacing':(type==='boro'?1.4:.15)*factor},labels);el.textContent=name;
    }
    cancelAnimationFrame(viewportFrame);
    viewportFrame=requestAnimationFrame(()=>{
      const visible=sites.filter(g=>Math.abs(g.xy[0]-cx)<=width*factor/2+7*factor && Math.abs(g.xy[1]-cy)<=height*factor/2+7*factor);
      document.dispatchEvent(new CustomEvent('mapviewport',{detail:{rows:visible.flatMap(g=>g.records.map(r=>r.row))}}));
    });
    zoomIn.disabled=zoom>=40;zoomOut.disabled=zoom<=1;
    const metersPerPixel=factor*11.12;
    const meters=[50,100,200,500,1000,2000,5000,10000].filter(n=>n/metersPerPixel<=80).pop()||50;
    scale.style.width=Math.round(meters/metersPerPixel)+'px';scale.textContent=meters<1000?meters+' m':meters/1000+' km';
  }
  function hide(restore=false){active?.el.classList.remove('is-selected');active=null;pinned=false;info.hidden=true;if(restore&&lastFocus?.isConnected){suppressFocus=true;lastFocus.focus({preventScroll:true});suppressFocus=false;}}
  function pretty(k,v){if(v==null||v==='')return 'Unreported';if(v===true)return 'Yes';if(v===false)return 'No';
    if(k.startsWith('date_and_time')&&/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v))return v.slice(0,10)+' · '+v.slice(11,16)+' NYC';
    return String(v);}
  function show(g,i=0,save=false){
    if(pinned&&!save)return;
    active?.el.classList.remove('is-selected');
    pinned=save;active=g;index=i;lastFocus=g.el;
    g.el.classList.add('is-selected');
    info.hidden=false;info.replaceChildren();
    const row=g.records[index].row, place=g.records[index].location;
    const pages=add('div','range-pages',null,info);
    add('span','',g.records.length>1?'Response '+(i+1)+' of '+g.records.length:'1 response',pages);
    if(g.records.length>1){
      btn(pages,'‹','Previous response',()=>show(g,(i+g.records.length-1)%g.records.length,true));
      btn(pages,'›','Next response',()=>show(g,(i+1)%g.records.length,true));
    }
    const close=btn(pages,'×','Close record details',()=>hide(true));
    close.classList.add('range-close');
    const header=add('div','range-info-head',null,info);
    add('strong','',row.species_description||'Species unreported',header);
    add('p','range-site',place.label,info);
    if(row.allocationInferred) {
      add('p','range-site','* Some information was incomplete. The animal count for this class was inferred. NYC reported '+row.originalAnimalCount+' animals across '+row.originalClass.replaceAll(';',' + ')+'.',info);
    }
    const dl=add('dl','',null,info);
    for(const k of [...Object.keys(fields),...Object.keys(row).filter(k=>!(k in fields)&&!k.startsWith(':')&&!['allocationInferred','originalClass','originalAnimalCount'].includes(k))]){
      if(k==='property' || k==='location')continue;
      if(k==='species_status' && row.species_status==='Domestic')continue;
      const value=row[k];
      const omitted=value==null || value===false ||
        (typeof value==='string' && /^(?:no|false|unreported|not reported|not recorded|unknown|n\/?a)?$/i.test(value.trim()));
      if(!omitted){
        const key=add('dt','',null,dl);
        const displayed=add('dd','',null,dl);
        window.writeMapLabel(key,fields[k]||k.replaceAll('_',' '));
        window.writeMapLabel(displayed,pretty(k,value));
      }
      if(k==='animal_class'){
        const sourceClasses = (row.originalClass || '').split(';').map(label=>label.trim());
        const domestic = row.species_status==='Domestic' || sourceClasses.includes('Domestic');
        const rvs = row.animal_class.split(' + ').includes('Small Mammals')
          ? sourceClasses.filter(label=>label==='Small Mammals-RVS' || label==='Small Mammals-non RVS')
          : [];
        if(domestic || rvs.length){
          add('dt','','Additional data',dl);
          const additional=add('dd','',null,dl);
          if(domestic)add('span','','Domestic',additional);
          if(rvs.length){
            const detail=add('details','range-definition',null,additional);
            const label=rvs.map(value=>value==='Small Mammals-RVS' ? 'RVS' : 'Non-RVS').join(' / ');
            const summary=add('summary','',label,detail);
            add('span','range-definition-icon','ⓘ',summary).setAttribute('aria-hidden','true');
            summary.setAttribute('aria-label',label+' definition');
            add('p','','RVS means rabies vector species, a species that can serve as a reservoir for rabies. Non-RVS means NYC recorded the animal outside that group. These are source categories. Rabies test results are separate information.',detail);
          }
        }
      }
    }
  }
  window.drawMap=function(rows, requests=rows){
    if(!host)setup();
    hide();const byPoint=new Map();
    const mappedRows=[];
    for(const row of rows){
      if(!locCache.has(row))locCache.set(row,GEO.locate(row));
      const location=locCache.get(row);if(!location||!location.point?.every(Number.isFinite))continue;
      const key=location.point.map(x=>x.toFixed(5)).join(',');
      if(!byPoint.has(key))byPoint.set(key,{xy:project(location.point),records:[]});
      byPoint.get(key).records.push({row,location});
      mappedRows.push(row);
    }
    sites=Array.from(byPoint.values()).sort((a,b)=>b.records.length-a.records.length);
    showLegend(mappedRows);
    markerScale=0;paint();return requests.filter(row=>GEO.locate(row)).length;
  };
  function renderMarkers(){
    // At city scale, group nearby sites around the most frequently reported site.
    // Recompute after zoom so individual parks and landmarks become selectable.
    groups=[];
    for(const site of sites){
      if(zoom>=10 && site.records.length>1){
        const columns=Math.ceil(Math.sqrt(site.records.length));
        site.records.forEach((record,index)=>{
          const x=(index%columns-(columns-1)/2)*factor*32;
          const y=(Math.floor(index/columns)-(Math.ceil(site.records.length/columns)-1)/2)*factor*32;
          groups.push({xy:[site.xy[0]+x,site.xy[1]+y],records:[record],siteCount:1});
        });
        continue;
      }
      const group=zoom<10 && groups.find(g=>Math.hypot(site.xy[0]-g.xy[0],site.xy[1]-g.xy[1])<factor*21);
      if(group){group.records.push(...site.records);group.siteCount++;}
      else groups.push({xy:site.xy,records:[...site.records],siteCount:1});
    }
    if(zoom<10){
      groups=groups.flatMap(group=>{
        const byClass=new Map();
        for(const record of group.records){
          const label=record.row.animal_class || 'Unknown';
          if(!byClass.has(label))byClass.set(label,[]);
          byClass.get(label).push(record);
        }
        if(byClass.size<2 || byClass.size>=5)return [group];
        return [...byClass.values()].map((records,index)=>{
          const angle=2*Math.PI*index/byClass.size-Math.PI/2;
          const distance=byClass.size===2 ? 15 : 20;
          const xy=[group.xy[0]+Math.cos(angle)*factor*distance,group.xy[1]+Math.sin(angle)*factor*distance];
          return {...group,xy,records};
        });
      });
    }
    if(active)hide();
    markers.replaceChildren();
    for(const g of groups){
      const totals=classTotals(g.records);
      const animalCount=[...totals.values()].reduce((sum,count)=>sum+count,0);
      const countKnown=g.records.some(({row})=>row.of_animals!=null);
      const countLabel=countKnown ? animalCount+' animals' : 'Animal count unknown';
      const attr={class:'range-marker',tabindex:g===groups[0]?0:-1,role:'button',
        'aria-label':g.records[0].location.label+', '+countLabel+', '+[...totals.keys()].join(', ')};
      const rad=Math.min(15,Math.max(9,7+Math.log10(animalCount+1)*3));
      g.el=svgEl('g',attr,markers);
      svgEl('circle',{r:rad+2,fill:'transparent'},g.el);
      symbol(g.el,totals,rad);
      svgEl('circle',{class:'range-selection',r:rad+4,fill:'#008c83','fill-opacity':.28,stroke:'#008c83','stroke-width':2},g.el);
      const text=svgEl('text',{class:'range-count'},g.el);
      text.textContent=countKnown ? animalCount : '?';
      g.el.onpointerenter=e=>{if(e.pointerType==='mouse')show(g);};
      g.el.onfocus=()=>{if(!suppressFocus)show(g);};g.el.onclick=()=>show(g,0,true);
      g.el.onkeydown=e=>{
        if(['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault();const delta={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
          let candidate=null,best=Infinity;
          for(const next of groups){
            const x=next.xy[0]-g.xy[0],y=next.xy[1]-g.xy[1],forward=x*delta[0]+y*delta[1];
            if(forward<=0 || Math.abs(next.xy[0]-cx)>width*factor/2 || Math.abs(next.xy[1]-cy)>height*factor/2)continue;
            const cost=Math.hypot(x,y)+Math.abs(x*delta[1]-y*delta[0])*1.5;
            if(cost<best){candidate=next;best=cost;}
          }
          if(candidate){pinned=false;g.el.setAttribute('tabindex','-1');candidate.el.setAttribute('tabindex','0');candidate.el.focus();}
          return;
        }
        if(e.key==='Enter'||e.key===' '){e.preventDefault();show(g,0,true);info.querySelector('.range-close').focus();}};
    }
  }
})();
