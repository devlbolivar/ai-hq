import { useId, type Dispatch } from 'react';
import {
  evaluateCompleteness,
  FORMAT_LABELS,
  NETWORK_FORMATS,
  NETWORKS,
  OBJECTIVES,
  type BrandKitIssue,
  type MissingNetworkField,
  type NetworkId,
  type NetworkStatus,
  type Objective,
} from '@ai-hq/domain';
import { NETWORK_COLORS } from '../../render/palette';
import { draftKit, type DraftAction, type DraftState } from './draft';
import { messagesByPath } from './issues';
import { INPUT } from './styles';

const FIELD_LABELS: Readonly<Record<MissingNetworkField, string>> = {
  handle: 'handle',
  objective: 'objetivo',
  frequency: 'publicaciones por semana',
  formats: 'formatos preferidos',
};

function statusText(status: NetworkStatus): string {
  if (status.status === 'ready') return 'Lista';
  if (status.status === 'inactive') return 'Inactiva';
  return `No disponible: ${status.missing.map((field) => FIELD_LABELS[field]).join(', ')}`;
}

interface NetworkFieldsProps {
  readonly state: DraftState;
  readonly dispatch: Dispatch<DraftAction>;
  /** Validation issues of the draft (domain, or the server's 400). */
  readonly issues: readonly Pick<BrandKitIssue, 'path' | 'message'>[];
}

/** Profiles of the 5 networks (US2, FR-009–FR-012); statuses follow the draft (FR-017). */
export function NetworkFields({ state, dispatch, issues }: NetworkFieldsProps) {
  const kit = draftKit(state);
  const completeness = evaluateCompleteness(kit);
  const messages = messagesByPath(issues);
  return (
    <section aria-labelledby="brand-kit-networks" className="mt-4">
      <h3 id="brand-kit-networks" className="text-sm font-semibold text-slate-100">
        Redes
      </h3>
      <div className="mt-2 space-y-3">
        {NETWORKS.map(({ id, name }) => (
          <NetworkGroup
            key={id}
            id={id}
            name={name}
            state={state}
            dispatch={dispatch}
            status={completeness.networks[id]}
            messages={messages}
          />
        ))}
      </div>
    </section>
  );
}

interface NetworkGroupProps {
  readonly id: NetworkId;
  readonly name: string;
  readonly state: DraftState;
  readonly dispatch: Dispatch<DraftAction>;
  readonly status: NetworkStatus;
  readonly messages: ReadonlyMap<string, string>;
}

function NetworkGroup({ id, name, state, dispatch, status, messages }: NetworkGroupProps) {
  const uid = useId();
  const profile = draftKit(state).networks[id];
  const base = `networks.${id}`;
  const error = (field: string) => messages.get(`${base}.${field}`);
  const describe = (field: string) =>
    error(field) ? { 'aria-invalid': true, 'aria-describedby': `${uid}-${field}` } : {};
  const errorText = (field: string) =>
    error(field) ? (
      <p id={`${uid}-${field}`} className="mt-1 text-xs text-rose-300">
        {error(field)}
      </p>
    ) : null;
  const formatErrors = [...messages].filter(([key]) => key.startsWith(`${base}.formats`));
  const formatErrorIds = formatErrors.map((_, index) => `${uid}-formats-${index}`).join(' ');

  return (
    <fieldset className="rounded-lg border border-slate-700 p-3">
      <legend className="flex items-center gap-2 px-1 text-sm font-medium">
        <span
          aria-hidden="true"
          data-network={id}
          className="inline-block h-3 w-3 rounded-full"
          style={{ backgroundColor: NETWORK_COLORS[id] }}
        />
        {name}
      </legend>
      <p className="text-xs text-slate-400" data-network-status={id}>
        {statusText(status)}
      </p>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          data-field={`${base}.active`}
          checked={profile.active}
          onChange={(event) =>
            dispatch({ type: 'setNetwork', network: id, patch: { active: event.target.checked } })
          }
        />
        Usar {name}
      </label>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <div>
          <label className="block text-xs">
            {name}: handle
            <input
              type="text"
              className={INPUT}
              data-field={`${base}.handle`}
              value={profile.handle}
              onChange={(event) =>
                dispatch({ type: 'setNetwork', network: id, patch: { handle: event.target.value } })
              }
              {...describe('handle')}
            />
          </label>
          {errorText('handle')}
        </div>
        <div>
          <label className="block text-xs">
            {name}: objetivo
            <select
              className={INPUT}
              data-field={`${base}.objective`}
              value={profile.objective ?? ''}
              onChange={(event) =>
                dispatch({
                  type: 'setNetwork',
                  network: id,
                  patch: {
                    objective: event.target.value === '' ? null : (event.target.value as Objective),
                  },
                })
              }
              {...describe('objective')}
            >
              <option value="">—</option>
              {OBJECTIVES.map((objective) => (
                <option key={objective.id} value={objective.id}>
                  {objective.name}
                </option>
              ))}
            </select>
          </label>
          {errorText('objective')}
        </div>
        <div>
          <label className="block text-xs">
            {name}: publicaciones por semana
            <input
              type="number"
              min={1}
              max={21}
              step={1}
              className={INPUT}
              data-field={`${base}.frequency`}
              value={state.frequencyText[id]}
              onChange={(event) =>
                dispatch({ type: 'setFrequency', network: id, text: event.target.value })
              }
              {...describe('frequency')}
            />
          </label>
          {errorText('frequency')}
        </div>
      </div>
      <fieldset className="mt-2">
        <legend className="text-xs">{name}: formatos preferidos</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {NETWORK_FORMATS[id].map((format, index) => (
            <label key={format} className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                data-field={index === 0 ? `${base}.formats` : undefined}
                aria-describedby={formatErrors.length ? formatErrorIds : undefined}
                checked={profile.formats.includes(format)}
                onChange={() => dispatch({ type: 'toggleFormat', network: id, format })}
              />
              {FORMAT_LABELS[format]}
            </label>
          ))}
        </div>
        {formatErrors.map(([key, message], index) => (
          <p key={key} id={`${uid}-formats-${index}`} className="mt-1 text-xs text-rose-300">
            {message}
          </p>
        ))}
      </fieldset>
    </fieldset>
  );
}
