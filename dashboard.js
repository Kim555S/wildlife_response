(() => {
  const {rows, updated} = window.DATA;
  const el = id => document.getElementById(id);
  const form = el('filters');
  const number = new Intl.NumberFormat('en-US');
  const dateFormat = new Intl.DateTimeFormat('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'});
  const periods = ['Midnight','Morning','Midday','Evening'];
  const boroughNames = ['Manhattan','Brooklyn','Queens','Bronx','Staten Island'];
  const colors = ['var(--chart)','var(--plot2)','var(--plot3)','var(--plot4)','var(--plot5)'];
  const domesticSpecies = new Map([
    ['chicken', 'Birds'], ['domestic duck', 'Birds'],
    ['cat', 'Mammals'], ['dog', 'Mammals'],
    ['rabbit', 'Small Mammals'], ['domestic rabbit', 'Small Mammals'],
    ['guinea pig', 'Small Mammals'], ['fancy mouse', 'Small Mammals'],
    ['goldfish', 'Fish'], ['honey bees', 'Insects'], ['honeybee', 'Insects']
  ]);
  const classAliases = new Map([
    ['Coyotes', 'Mammals'],
    ['Deer', 'Mammals'],
    ['Small Mammals-RVS', 'Small Mammals'],
    ['Small Mammals-non RVS', 'Small Mammals'],
    ['Marine Mammals-seals only', 'Marine Mammals'],
    ['Marine Mammals-whales, Dolphin', 'Marine Mammals'],
    ['Fish-numerous quantity', 'Fish'],
    ['Non Native Fish-(invasive)', 'Fish'],
    ['Raptors', 'Birds']
  ]);
  function animalClass(row) {
    const labels = (row.animal_class || 'Unknown').split(';').map(label => label.trim());
    const base = [...new Set(labels
      .filter(label => label !== 'Domestic')
      .map(label => classAliases.get(label) || label))];
    if (!base.length) {
      base.push(domesticSpecies.get(row.species_description?.trim().toLowerCase()) || 'Class unconfirmed');
    }
    return base.join(' + ');
  }
  function allocate(row) {
    const combo = animalClass(row);
    const labels = combo.split(' + ');
    const count = row.of_animals == null ? null : Number(row.of_animals);
    if (labels.length === 1 || !Number.isSafeInteger(count) || count < labels.length) {
      return [{...row, animal_class:combo, of_animals:count, originalClass:row.animal_class}];
    }
    const species = (row.species_description || '').toLowerCase();
    // Give each reported class one animal. Assign any remainder to a clearly named class.
    const bird = /dove|pigeon|duck|chicken|sparrow|goose|gull|swan/.test(species);
    const mammal = /squirrel|rabbit|mouse|rat\b|chipmunk|raccoon/.test(species);
    const primary = labels.findIndex(label =>
      (bird && label === 'Birds') || (mammal && label.startsWith('Small Mammals'))
    );
    return labels.map((label, index) => ({
      ...row,
      animal_class:label,
      of_animals:1 + (primary >= 0 ? (index === primary ? count - labels.length : 0) : Math.floor((count - labels.length + labels.length - 1 - index) / labels.length)),
      species_description:index === primary ? row.species_description : null,
      allocationInferred:true,
      originalClass:row.animal_class,
      originalAnimalCount:count
    }));
  }
  const entries = new Map(rows.map(row => [row, allocate(row)]));
  const animalPicker = el('animal-picker');
  const animalTrigger = el('animal-trigger');
  const animalMenu = el('animal-menu');
  const classOptions = el('class-options');
  const speciesSearch = el('species-search');
  const speciesOptions = el('species-options');
  const speciesOverlay = el('species-overlay');
  const speciesSelect = form.elements.species;
  const speciesByClass = new Map();

  function speciesLabel(entry) {
    const label = entry.species_description?.trim().replace(/\s+/g,' ') || '';
    if (/^(?:n\/?a|not recorded|unknown|-)?$/i.test(label)) return 'Species not recorded';
    if (/^honey\s*bees?$/i.test(label)) return 'Honey Bee';
    if (/^(?:morning|mourning) dove$/i.test(label)) return 'Mourning Dove';
    return label[0].toUpperCase()+label.slice(1);
  }
  function speciesKey(entry) {
    return speciesLabel(entry).toLowerCase();
  }
  for (const entry of [...entries.values()].flat()) {
    const kind=entry.animal_class;
    if (!speciesByClass.has(kind)) speciesByClass.set(kind,new Map());
    const names=speciesByClass.get(kind);
    const key=speciesKey(entry);
    if (!names.has(key)) names.set(key,speciesLabel(entry));
  }
  function optionButton(label, selected, onClick) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.setAttribute('aria-pressed',String(selected));
    button.addEventListener('click',onClick);
    return button;
  }
  function closeAnimalMenu(restoreFocus=false) {
    animalMenu.hidden=true;
    animalTrigger.setAttribute('aria-expanded','false');
    if (restoreFocus) animalTrigger.focus();
  }
  function updateAnimalLabel() {
    const kind=form.elements.kind.value;
    const species=speciesByClass.get(kind)?.get(speciesSelect.value);
    el('animal-selection').textContent=species ? kind+' · '+species : kind || 'All classes';
  }
  function alignSpecies() {
    const active=classOptions.querySelector('[aria-pressed="true"]');
    if (!active || speciesOverlay.hidden) return;
    const offset=active.getBoundingClientRect().top-animalMenu.getBoundingClientRect().top;
    speciesOverlay.style.top=Math.max(0,offset)+'px';
  }
  function paintSpecies() {
    const kind=form.elements.kind.value;
    const names=speciesByClass.get(kind);
    const query=speciesSearch.value.trim().toLowerCase();
    const choices=[...(names || [])].filter(([key])=>key.includes(query))
      .sort((a,b)=>a[1].localeCompare(b[1]));
    speciesOptions.replaceChildren();
    for (const [key,label] of [['','All'],...choices]){
      speciesOptions.append(optionButton(label,key===speciesSelect.value,()=>{
        speciesSelect.value=key;
        updateAnimalLabel();
        closeAnimalMenu(true);
        render();
      }));
    }
    if (!choices.length && query){
      const empty=document.createElement('p');
      empty.textContent='No matching species';
      speciesOptions.append(empty);
    }
  }
  function showSpecies() {
    const names=speciesByClass.get(form.elements.kind.value);
    speciesOverlay.hidden=!names;
    el('species-search-wrap').hidden=!names || names.size<=30;
    speciesSearch.value='';
    if (names) paintSpecies();
    alignSpecies();
  }
  function paintClasses() {
    classOptions.replaceChildren();
    for (const option of form.elements.kind.options){
      const button=optionButton(option.text,option.selected,()=>{
        if (form.elements.kind.value!==option.value) speciesSelect.value='';
        form.elements.kind.value=option.value;
        for (const item of classOptions.children) {
          const active=item===button;
          item.setAttribute('aria-pressed',String(active));
          if (item.hasAttribute('aria-controls')) item.setAttribute('aria-expanded',String(active));
        }
        updateAnimalLabel();
        showSpecies();
        if (!option.value) closeAnimalMenu(true);
        render();
      });
      if(option.value){
        button.setAttribute('aria-controls','species-overlay');
        button.setAttribute('aria-expanded',String(option.selected));
        const arrow=document.createElement('span');
        arrow.textContent='›';
        arrow.setAttribute('aria-hidden','true');
        button.append(arrow);
      }
      classOptions.append(button);
    }
  }
  animalTrigger.addEventListener('click',()=>{
    if (!animalMenu.hidden) return closeAnimalMenu();
    animalMenu.hidden=false;
    animalTrigger.setAttribute('aria-expanded','true');
    paintClasses();
    classOptions.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    showSpecies();
  });
  classOptions.addEventListener('scroll',alignSpecies);
  speciesSearch.addEventListener('input',paintSpecies);
  form.addEventListener('submit',event=>event.preventDefault());
  document.addEventListener('click',event=>{
    if (!animalPicker.contains(event.target)) closeAnimalMenu();
  });
  animalPicker.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !animalMenu.hidden){
      event.stopPropagation();
      closeAnimalMenu(true);
    }
  });

  const responseDate = row => row.date_and_time_of_ranger?.slice(0,10) || '';
  function period(row) {
    const stamp = row.date_and_time_of_ranger;
    return stamp ? periods[Math.floor(Number(stamp.slice(11,13)) / 6)] : 'Unknown';
  }
  function options(key, initial, values) {
    const field = form.elements[key];
    field.add(new Option(initial,'',true,true));
    for (const [value,label] of values) field.add(new Option(label,value));
  }
  const pairs = values => [...new Set(values)].sort().map(v => [v,v]);
  const localDate = day => dateFormat.format(new Date(day+'T12:00:00Z'));
  const dates = [...new Set(rows.map(responseDate).filter(Boolean))].sort();
  const firstDay = dates[0];
  const monthFormat = new Intl.DateTimeFormat('en-US', {month:'long',year:'numeric',timeZone:'UTC'});
  const months = [...new Set(dates.map(day => day.slice(0,7)))].reverse();
  options('period',firstDay ? localDate(firstDay)+' – Present' : 'All dates',[
    ['last7','Last 7 days'],
    ...months.map(month => [month,monthFormat.format(new Date(month+'-01T12:00:00Z'))])
  ]);
  function matchesPeriod(row, selection, start, end) {
    if(!selection) return true;
    const day=responseDate(row);
    return selection==='last7' ? day>=start && day<=end : day.startsWith(selection);
  }
  function nycDay(date) {
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const get=type=>parts.find(part=>part.type===type).value;
    return [get('year'),get('month'),get('day')].join('-');
  }
  options('time','All times',periods.map((v,i) => [v,v+' · '+['12–6 am','6 am–noon','noon–6 pm','6 pm–midnight'][i]]));
  options('kind','All classes',pairs([...entries.values()].flat().map(row => row.animal_class)));
  options('condition','All conditions',pairs(rows.map(r=>r.animal_condition || 'Not recorded'))
    .map(([value,label])=>[value,({'DOA':'Dead on arrival','N/A':'Not applicable'})[label] || label]));
  function styleFilter(name) {
    const select=form.elements[name];
    const label=select.parentElement;
    const field=document.createElement('div');
    field.className='species-field';
    label.before(field);
    field.append(label,select);
    select.hidden=true;
    select.tabIndex=-1;

    const trigger=optionButton('',false,()=>{
      if (!menu.hidden) return close();
      menu.hidden=false;
      trigger.setAttribute('aria-expanded','true');
      menu.replaceChildren(...Array.from(select.options,option=>optionButton(option.text,option.selected,()=>{
        select.value=option.value;
        update();
        close(true);
        render();
      })));
      menu.querySelector('[aria-pressed="true"]')?.focus();
    });
    trigger.id='filter-'+name;
    trigger.className='filter-trigger';
    trigger.removeAttribute('aria-pressed');
    trigger.setAttribute('aria-expanded','false');
    label.htmlFor=trigger.id;
    label.id=trigger.id+'-label';
    const value=document.createElement('span');
    value.id=trigger.id+'-value';
    trigger.setAttribute('aria-labelledby',label.id+' '+value.id);
    trigger.append(value);

    const menu=document.createElement('div');
    menu.className='filter-menu';
    menu.id=trigger.id+'-options';
    menu.hidden=true;
    trigger.setAttribute('aria-controls',menu.id);
    field.append(trigger,menu);

    function close(restoreFocus=false) {
      menu.hidden=true;
      trigger.setAttribute('aria-expanded','false');
      if (restoreFocus) trigger.focus();
    }
    function update() {
      value.textContent=select.selectedOptions[0]?.text || '';
    }
    document.addEventListener('click',event=>{
      if (!field.contains(event.target)) close();
    });
    field.addEventListener('keydown',event=>{
      if (event.key==='Escape' && !menu.hidden){
        event.stopPropagation();
        close(true);
      }
    });
    update();
    return ()=>{update();close();};
  }
  const resetStyledFilters=['period','time','condition'].map(styleFilter);
  const sumAnimals = records => records.reduce((sum,r) => sum + (Number(r.of_animals) || 0),0);
  function paintBoroughs(records) {
    const amounts = boroughNames.map(b => sumAnimals(records.filter(r => r.borough === b)));
    const total = amounts.reduce((a,b) => a+b,0);
    let start = 0;
    const sectors = amounts.map((count,i) => {
      const end = start + (total ? count / total * 100 : 0);
      const sector = colors[i]+' '+start+'% '+end+'%';
      start = end;
      return sector;
    });
    el('donut').style.background = total ? 'conic-gradient('+sectors.join(',')+')' : '#eceef2';
    el('mappedAnimals').textContent = number.format(total);
    el('boroughs').replaceChildren(...boroughNames.map((name,i) => {
      const li = document.createElement('li'), dot = document.createElement('i'), qty = document.createElement('b');
      dot.style.background = colors[i]; qty.textContent = number.format(amounts[i]);
      li.append(dot,name,qty); return li;
    }));
  }
  function paintActions(records) {
    const totals = new Map();
    for (const row of records) {
      const label = row.final_ranger_action || 'Not recorded';
      totals.set(label,(totals.get(label) || 0)+1);
    }
    const sorted = [...totals].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
    el('actions').replaceChildren(...sorted.map(([name,count]) => {
      const item = document.createElement('li');
      item.innerHTML = '<div class="action-label"><span></span><b></b></div><div class="track"><i></i></div>';
      window.writeMapLabel(item.querySelector('span'),name);
      item.querySelector('b').textContent = number.format(count);
      item.querySelector('i').style.width = (count/sorted[0][1]*100)+'%';
      return item;
    }));
    if (!records.length) el('actions').textContent = 'No matching responses.';
  }
  function render() {
    const selected = Object.fromEntries(new FormData(form));
    document.body.dataset.time = selected.time;
    const today=nycDay(new Date());
    const start=new Date(today+'T12:00:00Z');
    start.setUTCDate(start.getUTCDate()-6);
    const startDay=start.toISOString().slice(0,10);
    const matchesEntry = entry => (!selected.kind || entry.animal_class === selected.kind) &&
      (!selected.species || speciesKey(entry) === selected.species);
    const filtered = rows.filter(r => matchesPeriod(r,selected.period,startDay,today) &&
      (!selected.time || selected.time===period(r)) &&
      entries.get(r).some(matchesEntry) &&
      (!selected.condition || selected.condition===(r.animal_condition || 'Not recorded')));
    const mapRows = filtered.flatMap(row => entries.get(row).filter(matchesEntry));
    el('animals').textContent = number.format(sumAnimals(mapRows));
    el('requests').textContent = 'Across '+number.format(filtered.length)+(filtered.length===1?' ranger response':' ranger responses');
    paintActions(filtered);
    paintBoroughs(mapRows.filter(r => window.GEO.locate(r)));
    const mapped = window.drawMap(mapRows, filtered);
    el('status').textContent = !filtered.length ? (selected.period==='last7'
      ? 'No ranger responses match in the last 7 days. NYC updates the source monthly.'
      : 'No ranger responses match. Change a filter or select Reset.') :
      number.format(mapped)+' of '+number.format(filtered.length)+' filtered ranger responses mapped'+(mapped < filtered.length ? ' · '+number.format(filtered.length-mapped)+' without a confirmed location' : '');
  }
  document.addEventListener('mapviewport', e => paintBoroughs(e.detail.rows));
  el('updated').textContent=dateFormat.format(new Date(updated));
  form.addEventListener('change',event=>{
    if (event.target!==speciesSearch) render();
  });
  form.addEventListener('reset',()=>requestAnimationFrame(()=>{
    speciesSelect.value='';
    resetStyledFilters.forEach(reset=>reset());
    updateAnimalLabel();
    closeAnimalMenu();
    window.resetMapView?.();
    render();
  }));
  const about = document.querySelector('.about');
  function closeAbout(restoreFocus) {
    about.open = false;
    if (restoreFocus) about.querySelector('summary').focus();
  }
  about.querySelector('.about-close').addEventListener('click', () => closeAbout(true));
  document.addEventListener('click', e => {
    if (about.open && !about.contains(e.target)) closeAbout(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && about.open) closeAbout(true);
  });
  render();
})();
