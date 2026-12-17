import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { cancelSpeech, usePlayback } from './playback';
import type { Command, Filter, Finding, Item, Mode, Snapshot } from './types';
import { AccessGuide, SiteAccess, connectError, loadHint, onAccessChange, removeHostAccessRequest, requestError, requestHostAccess, restrictedPage, restrictedPageError } from '#browser';
import { Icon } from './icon';
import './panel.css';

const version = typeof chrome !== 'undefined' && chrome.runtime?.getManifest?.().version;

function App() {
  const [status, setStatus] = useState<'idle' | 'loading' | 'active' | 'error'>('idle');
  const [error, setError] = useState('');
  const [access, setAccess] = useState<'checking' | 'ready' | 'required' | 'requested' | 'unsupported'>('checking');
  const [host, setHost] = useState('Current page');
  const [mode, setMode] = useState<Mode>('reading');
  const [filter, setFilter] = useState<Filter>('all');
  const [tab, setTab] = useState<'explore' | 'findings'>('explore');
  const [data, setData] = useState<Snapshot | null>(null);
  const jumpToFinding = useRef<number | null>(null);
  const port = useRef<chrome.runtime.Port | null>(null);
  const requestTab = useRef<number | null>(null);
  const filterSelect = useRef<HTMLSelectElement>(null);
  const generation = useRef(0);
  const supported = typeof chrome !== 'undefined' && !!chrome.scripting;
  const active = status === 'active';
  const reading = active && tab === 'explore' && mode === 'reading';
  const item = tab === 'findings' ? data?.located : data?.current;
  const hasNext = !!data && data.index >= 0 && data.index < data.total - 1;
  const advance = useCallback(() => send({ type: 'move', direction: 1 }), []);
  const player = usePlayback(item, reading && hasNext, advance);
  const { state, setState: setPlayback } = player;
  const playing = state === 'playing';

  function disconnect() {
    generation.current++;
    setPlayback('idle');
    const old = port.current; port.current = null;
    old?.disconnect(); cancelSpeech();
  }
  function stop(message?: string) {
    disconnect(); setStatus('idle'); setData(null);
    setError(message || '');
  }
  function send(command: Command) {
    try { port.current?.postMessage(command); } catch { stop('Tabvious lost the connection. Click its toolbar icon and start again.'); }
  }
  function unsupportedPage() {
    setAccess('unsupported'); setHost('Unsupported page'); setError('');
  }
  async function checkAccess() {
    const attempt = generation.current;
    if (!supported) return unsupportedPage();
    let url: string | undefined;
    try {
      const [target] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (attempt !== generation.current) return;
      url = target?.url;
      if (!target?.id || restrictedPage(target.url)) return unsupportedPage();
      const [probe] = await chrome.scripting.executeScript({
        target: { tabId: target.id },
        func: () => document.body instanceof HTMLBodyElement ? location.hostname || 'Local file' : null
      });
      if (attempt !== generation.current) return;
      if (probe.result === null) return unsupportedPage();
      setHost(probe.result || 'Current page'); setAccess('ready');
    } catch (error) {
      if (attempt !== generation.current) return;
      if (restrictedPageError(error, url)) return unsupportedPage();
      setAccess(previous => previous === 'requested' ? previous : 'required'); setHost('Current page');
    }
  }
  async function requestAccess() {
    const attempt = generation.current;
    try {
      const [target] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!target?.id || attempt !== generation.current) return;
      await requestHostAccess(target.id);
      if (attempt !== generation.current) {
        await removeHostAccessRequest(target.id);
        return;
      }
      requestTab.current = target.id;
      setAccess('requested'); setError('');
    } catch {
      if (attempt === generation.current) setError(requestError);
    }
  }
  function clearRequest() {
    const tabId = requestTab.current;
    requestTab.current = null;
    if (tabId != null) void removeHostAccessRequest(tabId);
  }
  async function start() {
    disconnect(); setTab('explore');
    const attempt = generation.current;
    setStatus('loading'); setError(''); setData(null);
    let url: string | undefined;
    try {
      if (!supported) throw new Error(loadHint);
      const [target] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!target?.id) throw new Error('Open a webpage and try again.');
      url = target.url;
      if (attempt !== generation.current) return;
      if (restrictedPage(target.url)) { stop(); return unsupportedPage(); }
      await chrome.scripting.executeScript({ target: { tabId: target.id }, files: ['content.js'] });
      if (attempt !== generation.current) return;
      const connection = chrome.tabs.connect(target.id, { name: 'tabvious' });
      port.current = connection;
      connection.onMessage.addListener(message => {
        if (port.current !== connection) return;
        if (message.type === 'unsupported') { stop(); return unsupportedPage(); }
        if (message.type === 'snapshot') {
          if (!message.current || message.mode !== 'reading' || message.index >= message.total - 1) setPlayback('idle');
          setData(message); setStatus('active');
        }
      });
      connection.onDisconnect.addListener(() => {
        if (port.current !== connection) return;
        port.current = null; setPlayback('idle'); cancelSpeech(); setStatus('idle'); setData(null);
        setError('Tabvious lost the connection. Click its toolbar icon and start again.');
      });
      connection.postMessage({ type: 'start', mode, filter } satisfies Command);
    } catch (error) {
      if (attempt !== generation.current) return;
      if (restrictedPageError(error, url)) { stop(); return unsupportedPage(); }
      disconnect(); setStatus('error');
      setError(connectError);
      void checkAccess();
    }
  }
  useEffect(() => {
    if (!supported) return;
    const panelWindow = chrome.windows.getCurrent();
    const changed = async ({ windowId }: { windowId: number }) => {
      if ((await panelWindow).id !== windowId) return;
      stop(); setAccess('checking'); void checkAccess();
    };
    void checkAccess();
    const activation = (message: { type?: string }) => { if (message.type === 'activation') void checkAccess(); };
    chrome.runtime.onMessage.addListener(activation);
    const granted = () => { void checkAccess(); };
    const unwatch = onAccessChange(granted, () => { stop(); setAccess('checking'); void checkAccess(); });
    window.addEventListener('focus', granted);
    chrome.tabs.onActivated.addListener(changed);
    const updated = (tabId: number, change: { status?: string }) => {
      if (!change.status) return;
      void chrome.tabs.query({ active: true, currentWindow: true }).then(([target]) => {
        if (target?.id !== tabId) return;
        if (change.status === 'loading') { stop(); setAccess('checking'); }
        else void checkAccess();
      });
    };
    chrome.tabs.onUpdated.addListener(updated);
    const hide = () => { clearRequest(); disconnect(); };
    window.addEventListener('pagehide', hide);
    return () => { chrome.tabs.onUpdated.removeListener(updated); chrome.runtime.onMessage.removeListener(activation); unwatch(); window.removeEventListener('focus', granted); chrome.tabs.onActivated.removeListener(changed); window.removeEventListener('pagehide', hide); disconnect(); };
  }, []);
  useEffect(() => {
    if (access === 'ready' && status === 'idle') setError('');
    if (access === 'requested') return clearRequest;
  }, [access]);
  useEffect(() => {
    if (access !== 'required' && access !== 'requested') return;
    const timer = setInterval(() => { void checkAccess(); }, 1500);
    return () => clearInterval(timer);
  }, [access]);
  function chooseTab(value: 'explore' | 'findings') {
    if (value === tab) return;
    setPlayback('idle');
    setTab(value);
    if (value === 'explore') send({ type: 'resume' });
  }
  function changeMode(value: Mode) {
    setPlayback('idle');
    setMode(value);
    send({ type: 'mode', mode: value });
  }
  function changeFilter(value: Filter) {
    setPlayback('idle');
    setFilter(value);
    send({ type: 'filter', filter: value });
  }
  function move(direction: number) {
    setPlayback('idle');
    send({ type: 'move', direction });
  }
  function togglePlay() {
    if (playing) { setPlayback('paused'); return; }
    if (!hasNext) send({ type: 'filter', filter });
    setPlayback('playing');
  }
  const playLabel = playing ? 'Pause' : !hasNext && data && data.total > 1 ? 'Replay' : state === 'paused' ? 'Resume' : 'Auto-play';
  const needsAccess = access === 'required' || access === 'requested';
  const loading = status === 'loading';
  const pageStatus = loading ? 'Connecting…' : active ? 'Exploration active' :
    access === 'ready' ? 'Connected' : access === 'checking' ? 'Checking access…' :
    access === 'requested' ? 'Site access requested' : 'Not connected';
  const currentFinding = data?.currentFindingId ? data.findings.find(f => f.id === data.currentFindingId) : null;
  useLayoutEffect(() => {
    if (tab !== 'findings' || !jumpToFinding.current) return;
    const details = document.getElementById(`analysis-${jumpToFinding.current}`) as HTMLDetailsElement | null;
    jumpToFinding.current = null;
    if (details) {
      details.open = true;
      details.querySelector('summary')?.focus({ preventScroll: true });
      details.closest('li')?.scrollIntoView({ block: 'nearest' });
    }
  }, [tab]);
  const emptyFilter = mode === 'reading' && data?.total === 0;

  return <main>
    <header>
      <h1>
        <img src="icons/tabvious-20.png" srcSet="icons/tabvious-40.png 2x" width="20" height="20" alt="" />
        Tabvious {version && <small>v{version.replace(/\.0$/, '')}</small>}
      </h1>
      {active && <button className="stop" onClick={() => stop()}><Icon name="stop" />Stop</button>}
      <div className="page-line">
        {access === 'ready' && host !== 'Local file' && <span>Site</span>}
        <span className="host" title={host}>{host}</span>
        <span className="status" role="status">{pageStatus}</span>
      </div>
    </header>

    {error && <p className="message" role="alert"><Icon name="warning" />{error}</p>}
    {!active && <section className="start-state">
      {needsAccess ? <AccessGuide requested={access === 'requested'} request={requestAccess}
        cancel={() => setAccess('required')} /> : access === 'unsupported' ? <>
        <h2>Open a webpage to begin</h2>
        <p>Open an HTML page and click Tabvious. It can’t inspect internal browser pages, browser extension stores, PDFs or standalone SVGs.</p>
      </> : loading || access === 'checking' ? <>
        <h2>{loading ? 'Preparing the page…' : 'Checking page access…'}</h2>
        {loading && <button onClick={() => stop()}>Cancel</button>}
      </> : <>
        <h2>How does this page read?</h2>
        <p>Compare what you see on the page with what a screen reader might announce.</p>
        <ModeChoice mode={mode} onChange={changeMode} expanded />
        <button className="primary start" onClick={start}>Start exploring <Icon name="next" /></button>
        <SpeechSettings player={player} />
        {access === 'ready' && <SiteAccess key={host} />}
      </>}
    </section>}

    {active && data && <>
      <div className="tabs" role="tablist" aria-label="Panel view">
        {(['explore', 'findings'] as const).map(value => <button key={value} id={`${value}-tab`}
          role="tab" aria-selected={tab === value} aria-controls={`${value}-panel`} tabIndex={tab === value ? 0 : -1}
          onKeyDown={event => {
            if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 'explore' : event.key === 'End' ? 'findings' : value === 'explore' ? 'findings' : 'explore';
            chooseTab(next);
            document.getElementById(`${next}-tab`)?.focus();
          }} onClick={() => chooseTab(value)}>
          {value === 'explore' ? 'Explore' : <>Findings <span className="count">{data.findings.length}</span></>}
        </button>)}
      </div>

      <section role="tabpanel" id="explore-panel" aria-labelledby="explore-tab" hidden={tab !== 'explore'}>
        <ModeChoice mode={mode} onChange={changeMode} />
        {mode === 'reading' ? <label className="filter">Element type
          <select ref={filterSelect} value={filter} onChange={e => changeFilter(e.target.value as Filter)}>
            <option value="all">All supported content</option>
            <option value="headings">Headings</option>
            <option value="links">Links</option>
            <option value="buttons">Buttons</option>
            <option value="controls">Form controls</option>
          </select>
        </label> : <p className="hint">Click the page, then press <kbd>Tab</kbd> or <kbd>Shift</kbd> + <kbd>Tab</kbd>.</p>}

        {emptyFilter ? <div className="announcement empty">
          <p role="status">{filter === 'all' ? 'No supported elements on this page.' : 'No supported elements match this filter.'}</p>
          {filter !== 'all' && <button onClick={() => {
            changeFilter('all');
            filterSelect.current?.focus();
          }}>Show all content</button>}
        </div> : <div className="announcement">
          <div className="navigation">
            <h2>Approximate announcement</h2>
            {mode === 'reading' && <span>{Math.max(0, data.index + 1)} / {data.total}</span>}
          </div>
          <Announcement text={data.current?.announcement || 'Waiting for a page element to receive focus.'} />
          {mode === 'reading' && <progress aria-label="Reading position" value={Math.max(0, data.index + 1)} max={data.total || 1} />}
        </div>}

        {reading && !emptyFilter && <>
          <div className="transport" role="group" aria-label="Reading controls">
            <button disabled={data.index <= 0} onClick={() => move(-1)}><Icon name="prev" />Previous</button>
            <button className="primary" disabled={data.total < 2} onClick={togglePlay}
              aria-keyshortcuts={playing ? 'Escape' : undefined} aria-describedby="pace-note">
              <Icon name={playing ? 'pause' : playLabel === 'Replay' ? 'replay' : 'play'} />{playLabel}
            </button>
            <button disabled={!hasNext} onClick={() => move(1)}>Next<Icon name="next" /></button>
          </div>
          <SpeedControl player={player} />
          <div id="pace-note" className="pace-note">{data.total < 2 ? 'Only one element matches.' :
            !hasNext ? 'End of selection.' :
            state === 'paused' ? 'Paused on this element.' :
            player.aloud && !player.error ? 'Advances when speech finishes.' :
            `About ${(player.duration / 1000).toFixed(1)} s for this item.`}
            {playing && <span><kbd>Esc</kbd> to pause</span>}</div>
        </>}
        {!emptyFilter && <SpeechSettings player={player} showSpeed={!reading} />}
        {currentFinding && <button className={`related-finding ${currentFinding.kind}`} onClick={() => {
          jumpToFinding.current = currentFinding.id;
          chooseTab('findings');
          send({ type: 'locate', id: currentFinding.id });
        }}>
          <Icon name={currentFinding.kind === 'review' ? 'review' : 'warning'} />
          {currentFinding.title}<span>View analysis</span><Icon name="next" />
        </button>}
        {data.current && <ElementDetails item={data.current} />}
      </section>

      <section role="tabpanel" id="findings-panel" aria-labelledby="findings-tab" hidden={tab !== 'findings'}>
        {tab === 'findings' && <Findings data={data} send={send} />}
      </section>
      <details className="limits">
        <summary>Scope &amp; unsupported content<Icon name="down" /></summary>
        <ul>{data.warnings.map(w => <li key={w}>{w}</li>)}</ul>
        <p>NVDA, JAWS and VoiceOver may announce items differently. Tabvious describes roles and states in English and keeps page text in its original language.</p>
      </details>
    </>}
    <footer>
      <p><Icon name="lock" />Page content stays on this device.</p>
      <p>Verify results with a real screen reader.</p>
    </footer>
  </main>;
}

function Findings({ data, send }: { data: Snapshot; send: (command: Command) => void }) {
  const [filter, setFilter] = useState<'all' | Finding['kind']>('all');
  const [checkStarted, setCheckStarted] = useState<number | null>(null);
  const issues = data.findings.filter(f => f.kind === 'problem').length;
  const counts = { all: data.findings.length, problem: issues, review: data.findings.length - issues };
  const visible = data.findings.filter(f => filter === 'all' || f.kind === filter);
  return <>
    <div className="finding-meta">
      <h2>Accessibility findings</h2>
      <button onClick={() => {
        setCheckStarted(data.scan);
        send({ type: 'recheck' });
      }}><Icon name="replay" />Recheck</button>
    </div>
    <p className="hint">Issues include missing names and low text contrast. Under Review, check roles, keyboard access and image descriptions.</p>
    {checkStarted !== null && <p className="check-result" role="status">{checkStarted === data.scan ? 'Checking…' :
      `Checked again. ${counts.all} ${counts.all === 1 ? 'finding' : 'findings'}.`}</p>}
    {counts.all > 0 && <div className="finding-filters" role="group" aria-label="Filter findings">
      {(['all', 'problem', 'review'] as const).map(value => <button key={value}
        aria-pressed={value === filter} onClick={() => setFilter(value)}>
        {value === 'all' ? 'All' : value === 'problem' ? 'Issues' : 'Review'} <span>{counts[value]}</span>
      </button>)}
    </div>}
    {!counts.all ? <div className="empty">
      <h3>No findings in these checks</h3>
      <p>Try completing a task on the page using only the keyboard.</p>
    </div> : !visible.length ? <div className="empty">
      <h3>{filter === 'review' ? 'Nothing to review' : 'No issues found'}</h3>
      <button onClick={() => setFilter('all')}>Show all findings</button>
    </div> : <ol className="findings">{visible.map(finding => {
      const selected = data.located?.id === finding.id;
      const key = `finding-${finding.id}`;
      return <li key={key}>
        <div className="finding-meta">
          <h3 className={finding.kind} id={key} aria-label={`${finding.kind === 'problem' ? 'Issue' : 'Review'}, ${finding.title}`}>
            <Icon name={finding.kind === 'problem' ? 'warning' : 'review'} />{finding.title}
          </h3>
          <button aria-describedby={key} aria-current={selected ? 'location' : undefined}
            onClick={() => send({ type: 'locate', id: finding.id })}>
            <Icon name={selected ? 'check' : 'locate'} />Locate on page
          </button>
        </div>
        {finding.preview && <p className="preview" dir="auto">{finding.preview}</p>}
        <code>{finding.element}</code>
        <p>{finding.evidence}</p>
        {selected && <p role="status">{finding.preview ? 'Highlighted on the page.' : `Located: ${data.located?.announcement}`}</p>}
        <details id={`analysis-${finding.id}`}>
          <summary aria-describedby={key}>Impact &amp; fix<Icon name="down" /></summary>
          <p><strong>Impact</strong> {finding.impact}</p>
          <p><strong>Suggested fix</strong> {finding.fix}</p>
          <div className="example"><small>Example {finding.exampleLanguage ?? 'HTML'}</small><code>{finding.example}</code></div>
        </details>
      </li>;
    })}</ol>}
  </>;
}

function Announcement({ text }: { text: string }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    setExpanded(false);
    const node = paragraph.current!;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
      setOverflows(node.scrollHeight > lineHeight * 4 + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [text]);
  return <div className="spoken">
    <p ref={paragraph} id="current-announcement" aria-live="polite" aria-atomic="true" dir="auto"
      className={expanded ? undefined : 'clamped'}>{text}</p>
    {overflows && <button aria-expanded={expanded} aria-controls="current-announcement"
      onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show full text'}<Icon name="down" /></button>}
  </div>;
}

function ModeChoice({ mode, onChange, expanded = false }: { mode: Mode; onChange: (mode: Mode) => void; expanded?: boolean }) {
  return <fieldset className={expanded ? 'mode expanded' : 'mode'}>
    <legend>Navigation mode</legend>
    {(['reading', 'focus'] as const).map(value => <label key={value}>
      <input type="radio" name="mode" checked={mode === value} onChange={() => onChange(value)}
        aria-label={value === 'reading' ? 'Reading navigation' : 'Keyboard focus'} />
      <span>{value === 'reading' ? 'Reading navigation' : 'Keyboard focus'}
        {expanded && <small>{value === 'reading' ? 'Read one item at a time or use Auto-play.' : 'Follow focus as you press Tab or Shift+Tab.'}</small>}
      </span>
    </label>)}
  </fieldset>;
}

type Player = ReturnType<typeof usePlayback>;
function SpeedControl({ player }: { player: Player }) {
  return <label className="speed">
    <span>Speed</span>
    <input type="range" aria-label="Reading speed" min="0.5" max="2" step="0.1" value={player.speed}
      style={{ '--fill': `${(player.speed - 0.5) / 1.5 * 100}%` } as React.CSSProperties}
      aria-valuetext={`${player.speed} times normal speed`} onChange={e => player.setSpeed(e.target.valueAsNumber)} />
    <output>{player.speed.toFixed(1)}×</output>
  </label>;
}

function SpeechSettings({ player, showSpeed = true }: { player: Player; showSpeed?: boolean }) {
  return <section className="speech" aria-label="Speech">
    <label className="toggle"><input type="checkbox" checked={player.aloud} disabled={!player.canSpeak}
      onChange={e => player.setAloud(e.target.checked)} />Read aloud</label>
    <details>
      <summary>{showSpeed ? 'Voice & speed' : 'Voice settings'}<Icon name="down" /></summary>
      <label>Local voice
        <select value={player.voice} disabled={!player.canSpeak} onChange={e => player.setVoice(e.target.value)}>
          <option value="auto">Automatic · match page language</option>
          {player.voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
        </select>
      </label>
      {showSpeed && <SpeedControl player={player} />}
      {!player.canSpeak ? <p>This browser can’t read text aloud.</p> :
        !player.voices.length && !player.error && <p>No local voices are available. You can still read the preview.</p>}
    </details>
    {player.error && <p role="status"><Icon name="warning" />{player.error}</p>}
  </section>;
}

function ElementDetails({ item }: { item: Item }) {
  return <>
    <section className="details">
      <h2>Element details</h2>
      <dl>
        {item.role !== 'text' && <><dt>Name</dt><dd dir="auto">{item.name || <span>Not provided</span>}</dd></>}
        <dt>Role</dt><dd>{item.role}</dd>
        {item.role !== 'text' && <>
          <dt>State</dt><dd>{item.states.join(', ') || <span>No explicit state</span>}</dd>
          <dt>Description</dt><dd dir="auto">{item.description || <span>Not provided</span>}</dd>
        </>}
        {item.level && <><dt>Heading level</dt><dd>{item.level}</dd></>}
        <dt>Language</dt><dd>{item.lang || <span>Not specified</span>}</dd>
      </dl>
    </section>
    <details>
      <summary>Why this announcement?<Icon name="down" /></summary>
      <ul>{item.reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
      <p>Tabvious uses dom-accessibility-api for this preview. What you hear depends on your browser and screen reader.</p>
    </details>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
