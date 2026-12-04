import {
  DestroyRef,
  inject,
  InjectionToken,
  Injector,
  Provider,
  runInInjectionContext,
  untracked,
} from '@angular/core';
import { EffectNotification, OnIdentifyEffects, OnRunEffects } from '@ngrx/effects';
import { Action, ActionReducer, ReducerManager } from '@ngrx/store';
import { Observable, Subject, takeUntil } from 'rxjs';
import { RegisterEffectsService } from '../services/register-effects.service';

/** What a keyed state registers for a feature key. */
export interface KeyedStateDefinition<Facade> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  reducer: ActionReducer<any, Action>;
  /** Records of functional effects (`createEffect(..., { functional: true })`), as returned by the ngdux effect creators. */
  effects?: object[];
  facade: Facade;
}

/**
 * Creates the definition of the state of `key`, registered under `featureKey`. It runs in the injection
 * context of the injector that created the keyed states, so `inject()` can be used, also in the default
 * parameters of the functional effects.
 */
export type KeyedStateFactory<Facade> = (featureKey: string, key: string) => KeyedStateDefinition<Facade>;

export interface KeyedStatesOptions {
  /** Maps a key to its store feature key. Default: `${featureName}.${key}`. */
  featureKey?: (featureName: string, key: string) => string;
}

/**
 * States of the same feature, one per key, created at runtime. The reducer and effects of a key are
 * registered on its first use and removed by {@link KeyedStates.remove} or when the injector is destroyed.
 */
export interface KeyedStates<Facade> {
  /**
   * Returns the facade of the state for `key`, registering the state on first use. Safe to call in a `computed`.
   */
  get(key: string): Facade;
  /** Whether the state for `key` is registered. */
  has(key: string): boolean;
  /**
   * Removes the reducer and stops the effects of `key`; the next `get(key)` starts from the initial state.
   * Facades returned for the key before must not be used any more.
   */
  remove(key: string): void;
  /** Keys whose state is registered. */
  keys(): string[];
}

/** Copies the effects record into a new effects source that stops its effects when `stop` emits. */
function stoppable(effectsRecord: object, id: string, stop: Observable<void>): OnIdentifyEffects & OnRunEffects {
  const ownRun = (effectsRecord as Partial<OnRunEffects>).ngrxOnRunEffects?.bind(effectsRecord);

  return {
    ...effectsRecord,
    ngrxOnIdentifyEffects: () => id,
    ngrxOnRunEffects: (resolvedEffects$: Observable<EffectNotification>) =>
      (ownRun ? ownRun(resolvedEffects$) : resolvedEffects$).pipe(takeUntil(stop)),
  };
}

/**
 * Creates the keyed states of a feature. Must be called in an injection context: the factory runs in it, and the
 * states are removed when its injector is destroyed. A feature key belongs to one instance; to share the states,
 * provide them in a common parent injector.
 */
export function createKeyedStates<Facade>(
  featureName: string,
  factory: KeyedStateFactory<Facade>,
  options: KeyedStatesOptions = {},
): KeyedStates<Facade> {
  const injector = inject(Injector);
  const reducerManager = inject(ReducerManager);
  const registerEffectsService = inject(RegisterEffectsService);
  const toFeatureKey = options.featureKey ?? ((name: string, key: string) => `${name}.${key}`);
  const states = new Map<string, { facade: Facade; featureKey: string; stop: Subject<void> }>();
  let destroyed = false;

  const register = (key: string) => {
    const featureKey = toFeatureKey(featureName, key);
    if (featureKey in reducerManager.currentReducers) {
      throw new Error(
        `The feature key "${featureKey}" is already registered in the store. Provide the keyed states in a common injector to share them.`,
      );
    }

    const stop = new Subject<void>();
    const facade = untracked(() =>
      runInInjectionContext(injector, () => {
        const { reducer, effects = [], facade } = factory(featureKey, key);
        reducerManager.addReducer(featureKey, reducer);
        registerEffectsService.registerEffects(
          effects.map((effectsRecord, index) => stoppable(effectsRecord, `${featureKey}#${index}`, stop)),
        );
        return facade;
      }),
    );
    states.set(key, { facade, featureKey, stop });
    return facade;
  };

  const remove = (key: string) => {
    const state = states.get(key);
    if (!state) {
      return;
    }

    states.delete(key);
    state.stop.next();
    state.stop.complete();
    untracked(() => {
      // NgRx keeps the state of a removed reducer when no other state changes (ngrx/platform#823), so it is cleared first.
      reducerManager.addReducer(state.featureKey, () => undefined);
      reducerManager.removeReducer(state.featureKey);
    });
  };

  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    [...states.keys()].forEach(remove);
  });

  return {
    get(key: string): Facade {
      if (destroyed) {
        throw new Error(`The keyed states of "${featureName}" are used after their injector was destroyed.`);
      }
      return states.get(key)?.facade ?? register(key);
    },
    has: (key: string) => states.has(key),
    remove,
    keys: () => [...states.keys()],
  };
}

/** Provides the keyed states of a feature under `token`, scoped to the injector that provides it. */
export function provideKeyedStates<Facade>(
  featureName: string,
  token: InjectionToken<KeyedStates<Facade>>,
  factory: KeyedStateFactory<Facade>,
  options?: KeyedStatesOptions,
): Provider {
  return { provide: token, useFactory: () => createKeyedStates(featureName, factory, options) };
}
