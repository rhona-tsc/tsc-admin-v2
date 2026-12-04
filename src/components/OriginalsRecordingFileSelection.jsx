import { defaultRecordingFileIds, takeFileIds } from '../utils/originalsRecordingSelection';

export default function OriginalsRecordingFileSelection({ takes, assets, selectedIds, onChange, disabled }) {
  const ids = new Set(takes.flatMap(takeFileIds));
  const files = assets.filter(asset => ids.has(String(asset._id)) && asset.state === 'active');
  const selected = selectedIds ?? defaultRecordingFileIds(takes);
  const diFiles = files.filter(asset => /(?:^|[\s_-])DI(?:[\s_.-]|$)/i.test(asset.originalName || ''));
  return <fieldset disabled={disabled} className="mt-3 rounded-lg border p-3">
    <legend className="px-1 text-sm font-semibold">Files musicians will record against</legend>
    <p className="mb-3 text-xs text-gray-600">Choose the parts to include in the approved backing track—for example, just the DI guitars. All files in this contribution stay available to the producer for mixing. This does not change the contributor’s credit or royalty share.</p>
    {diFiles.length > 0 && <button type="button" className="mb-3 rounded border px-3 py-2 text-xs" onClick={() => onChange(diFiles.map(asset => String(asset._id)))}>Select DI files ({diFiles.length})</button>}
    <div className="space-y-2">{files.map(asset => <label key={asset._id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={selected.includes(String(asset._id))} onChange={event => onChange(event.target.checked ? [...selected, String(asset._id)] : selected.filter(id => id !== String(asset._id)))} /><span className="break-words">{asset.originalName}<span className="block text-xs text-gray-500">{selected.includes(String(asset._id)) ? 'Recording reference + production file' : 'Production file only'}</span></span></label>)}</div>
    {!selected.length && <p role="alert" className="mt-2 text-xs text-red-700">Choose at least one recording reference file.</p>}
    <p className="mt-2 text-xs text-gray-500">Avoid selecting a mix and its individual tracks together—they would double up.</p>
  </fieldset>;
}
