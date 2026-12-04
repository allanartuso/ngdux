import {
  computed,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { createAction, createReducer, on, props, provideState, provideStore, Store } from '@ngrx/store';
import { map } from 'rxjs';
import { createKeyedStates, KeyedStates, provideKeyedStates } from './keyed-state';

@Injectable()
class GreetingService {
  greet(name: string): string {
    return `Hello ${name}`;
  }
}

interface CounterFacade {
  count: () => number | undefined;
  greeting: () => string | undefined;
  increment: () => void;
}

function createCounter(featureKey: string) {
  const increment = createAction(`[${featureKey}] Increment`);
  const greeted = createAction(`[${featureKey}] Greeted`, props<{ greeting: string }>());
  const reducer = createReducer(
    { count: 0, greeting: undefined as string | undefined },
    on(increment, state => ({ ...state, count: state.count + 1 })),
    on(greeted, (state, { greeting }) => ({ ...state, greeting })),
  );
  const effects = {
    greet$: createEffect(
      (actions$ = inject(Actions), service = inject(GreetingService)) =>
        actions$.pipe(
          ofType(increment),
          map(() => greeted({ greeting: service.greet(featureKey) })),
        ),
      { functional: true },
    ),
  };
  const store = inject(Store);
  const state = store.selectSignal(
    state => (state as Record<string, ReturnType<typeof reducer> | undefined>)[featureKey],
  );
  const facade: CounterFacade = {
    count: () => state()?.count,
    greeting: () => state()?.greeting,
    increment: () => store.dispatch(increment()),
  };

  return { reducer, effects: [effects], facade };
}

const Counters = new InjectionToken<KeyedStates<CounterFacade>>('Counters');

describe('keyed states', () => {
  let counters: KeyedStates<CounterFacade>;
  let store: Store;

  function rootState(): Record<string, unknown> {
    let state: Record<string, unknown> = {};
    store.subscribe(value => (state = value as Record<string, unknown>)).unsubscribe();
    return state;
  }

  function childInjector(): EnvironmentInjector {
    return createEnvironmentInjector(
      [GreetingService, provideKeyedStates('counter', Counters, createCounter)],
      TestBed.inject(EnvironmentInjector),
    );
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideStore(), GreetingService, provideKeyedStates('counter', Counters, createCounter)],
    });
    counters = TestBed.inject(Counters);
    store = TestBed.inject(Store);
  });

  it('registers the state of a key on first use, with effects resolved in the providing injector', () => {
    const facade = counters.get('a');

    expect(facade.count()).toBe(0);
    facade.increment();

    expect(facade.count()).toBe(1);
    expect(facade.greeting()).toBe('Hello counter.a');
    expect(counters.get('a')).toBe(facade);
    expect(counters.keys()).toEqual(['a']);
  });

  it('keeps the states of different keys apart', () => {
    counters.get('a').increment();

    expect(counters.get('b').count()).toBe(0);
    expect(counters.get('a').count()).toBe(1);
  });

  it('removes the reducer and stops the effects of a released key', () => {
    const facade = counters.get('a');
    const greet = jest.spyOn(TestBed.inject(GreetingService), 'greet');

    counters.remove('a');
    facade.increment();

    expect(rootState()['counter.a']).toBeUndefined();
    expect(greet).not.toHaveBeenCalled();
    expect(counters.has('a')).toBe(false);
  });

  it('starts from the initial state when a released key is used again', () => {
    counters.get('a').increment();
    counters.remove('a');

    const facade = counters.get('a');
    facade.increment();

    expect(facade.count()).toBe(1);
    expect(facade.greeting()).toBe('Hello counter.a');
  });

  it('shares the states through a common injector', () => {
    const child = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));

    counters.get('a').increment();

    expect(child.get(Counters).get('a').count()).toBe(1);
  });

  it('refuses a key held by another instance', () => {
    const injector = childInjector();
    counters.get('a');

    expect(() => injector.get(Counters).get('a')).toThrow(
      'The feature key "counter.a" is already registered in the store. Provide the keyed states in a common injector to share them.',
    );
  });

  it('releases the keys of an instance when its injector is destroyed', () => {
    const injector = childInjector();
    injector.get(Counters).get('a');

    injector.destroy();

    expect(rootState()['counter.a']).toBeUndefined();
  });

  it('refuses to register states after its injector was destroyed', () => {
    const injector = childInjector();
    const destroyedCounters = injector.get(Counters);

    injector.destroy();

    expect(() => destroyedCounters.get('a')).toThrow(
      'The keyed states of "counter" are used after their injector was destroyed.',
    );
    expect(rootState()['counter.a']).toBeUndefined();
  });

  it('can be used in a computed', () => {
    const key = signal('a');
    const facade = computed(() => counters.get(key()));

    facade().increment();
    key.set('b');

    expect(facade().count()).toBe(0);
    expect(counters.keys()).toEqual(['a', 'b']);
  });

  it('passes the key to the factory', () => {
    const factory = jest.fn(createCounter);
    const keyed = TestBed.runInInjectionContext(() => createKeyedStates('counter', factory));

    keyed.get('a');

    expect(factory).toHaveBeenCalledWith('counter.a', 'a');
  });

  it('maps keys to custom feature keys', () => {
    const custom = TestBed.runInInjectionContext(() =>
      createKeyedStates('counter', createCounter, { featureKey: (name, key) => `${name}/${key}` }),
    );

    custom.get('a').increment();

    expect(rootState()['counter/a']).toEqual({ count: 1, greeting: 'Hello counter/a' });
  });

  it('refuses a feature key registered by other means', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideStore(),
        provideState('counter.a', createReducer({})),
        GreetingService,
        provideKeyedStates('counter', Counters, createCounter),
      ],
    });

    expect(() => TestBed.inject(Counters).get('a')).toThrow('The feature key "counter.a" is already registered');
  });
});
