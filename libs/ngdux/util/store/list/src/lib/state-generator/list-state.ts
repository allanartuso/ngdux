import { AbstractType, EnvironmentProviders, inject, InjectionToken, Provider } from '@angular/core';
import { ListNotificationService, ListService } from '@ngdux/data-model-common';
import { KeyedStates, KeyedStatesOptions, provideKeyedStates } from '@ngdux/store-common';
import { provideEffects } from '@ngrx/effects';
import { Action, createFeatureSelector, provideState, Store } from '@ngrx/store';
import { ListFacade, ListState } from '../models/list.model';
import { NotificationServicePlaceholder } from '../services/list-notification-service';
import { createListActions } from './list-actions';
import { createListEffects } from './list-effects';
import { createListFacade, provideListFacade } from './list-facade';
import { createListEntityAdapter, createListReducer } from './list-reducer';
import { createListSelectors } from './list-selectors';

export function createListState<T extends object, E, S extends object = T, Params = Record<string, string>>(
  featureName: string,
  idKey?: string,
) {
  const actions = createListActions<T, E, S, Params>(featureName);
  const entityAdapter = createListEntityAdapter<S>(idKey);
  const reducer = createListReducer<T, E, S, Params>(entityAdapter, actions);
  const getState = createFeatureSelector<ListState<S, E, Params>>(featureName);
  const selectors = createListSelectors<S, E, Params>(entityAdapter, getState);

  return {
    actions,
    reducer: (state: ListState<S, E, Params>, action: Action): ListState<S, E, Params> => reducer(state, action),
    selectors,
    entityAdapter,
  };
}

export function provideListState<
  Data extends object,
  Error = unknown,
  Summary extends object = Data,
  Params = Record<string, string>,
>(
  featureKey: string,
  facadeToken: InjectionToken<ListFacade<Data, Error, Summary, Params>>,
  service: AbstractType<ListService<Data, Summary, Params>>,
  notificationService: AbstractType<ListNotificationService<Error>> = NotificationServicePlaceholder<Error>,
): (Provider | EnvironmentProviders)[] {
  const { actions, selectors, reducer } = createListState<Data, Error, Summary, Params>(featureKey);

  return [
    provideState(featureKey, reducer),
    provideListFacade(facadeToken, actions, selectors),
    provideEffects([
      createListEffects(
        actions,
        selectors,
        () => inject(service),
        () => inject(notificationService),
      ),
    ]),
    service as Provider,
    notificationService as Provider,
  ];
}

export type KeyedListStates<
  Data extends object,
  Error = unknown,
  Summary extends object = Data,
  Params = Record<string, string>,
> = KeyedStates<ListFacade<Data, Error, Summary, Params>>;

/**
 * Like {@link provideListState}, but with one list state per key, created at runtime:
 * `inject(token).get(key)` returns the facade of the state with the feature key `${featureName}.${key}`.
 */
export function provideKeyedListState<
  Data extends object,
  Error = unknown,
  Summary extends object = Data,
  Params = Record<string, string>,
>(
  featureName: string,
  token: InjectionToken<KeyedListStates<Data, Error, Summary, Params>>,
  service: AbstractType<ListService<Data, Summary, Params>>,
  notificationService: AbstractType<ListNotificationService<Error>> = NotificationServicePlaceholder<Error>,
  options?: KeyedStatesOptions,
): Provider[] {
  return [
    provideKeyedStates(
      featureName,
      token,
      featureKey => {
        const { actions, selectors, reducer } = createListState<Data, Error, Summary, Params>(featureKey);
        return {
          reducer,
          effects: [
            createListEffects(
              actions,
              selectors,
              () => inject(service),
              () => inject(notificationService),
            ),
          ],
          facade: createListFacade(actions, selectors, inject(Store)),
        };
      },
      options,
    ),
    service as Provider,
    notificationService as Provider,
  ];
}
