# @ngdux/store-common

Shared building blocks of the ngdux stores.

## Keyed states

`createKeyedStates` and `provideKeyedStates` create states of the same feature, one per key, at runtime. They are the base
of `provideKeyedListState` (`@ngdux/list`) and `provideKeyedFormState` (`@ngdux/form`) and work with any reducer,
functional effects and facade:

```
export const CountersStates = new InjectionToken<KeyedStates<CounterFacade>>('CountersStates');

providers: [
  provideKeyedStates('counter', CountersStates, featureKey => {
    const { actions, selectors, reducer, effects } = createCounterState(featureKey);
    return { reducer, effects: [effects], facade: createCounterFacade(actions, selectors, inject(Store)) };
  }),
];

inject(CountersStates).get('a').increment();
```

- The factory receives the feature key and the key, and runs once per feature key, in the injection context of the
  injector that provides the token. Use the key to scope requests, for example to load the resource it identifies.
- The effects must be records of functional effects (`createEffect(..., { functional: true })`).
- `get(key)` registers the reducer and effects on first use and is safe to call in a `computed`.
- `remove(key)` removes the reducer and stops the effects of the key; destroying the injector that provides the token
  removes all its keys. The next `get(key)` starts from the initial state.
- A feature key belongs to one instance. To share the states, provide the token in a common parent injector (for
  example the root, which also keeps the states alive). A feature key held by another instance or registered by other
  means (for example `provideState`) is refused.
- The feature key is `${featureName}.${key}` by default; pass `{ featureKey: (featureName, key) => ... }` to change it.

## Running unit tests

Run `nx test ngdux-util-store-common` to execute the unit tests.
