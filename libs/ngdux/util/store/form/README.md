# @ngdux/form

The @ngdux/form gives you a full state to simplify how to create, load, save and delete a resource.
It was created to reduce the ngrx/store boilerplate code

## Installation

npm install @ngdux/form

## Signals and observables

Every facade state property is available as both a read-only Angular signal and an observable. Read signals with `facade.resource()`, `facade.isReady()` or `facade.isLoading()`. Existing observable APIs such as `facade.resource$`, `facade.isReady$` and `facade.isLoading$` remain available.

Signals use the same NgRx selectors as the observables and reflect state changes synchronously. Dispatch methods such as `load`, `create`, `save`, `delete` and `reset` work with both APIs.

Reset clears the form and unsubscribes from pending requests. Calling a mutation that the service does not implement sets the request state to `FAILURE` and emits a `mutationUnavailable` action with the operation name.

The deprecated `AbstractFormFacade`, `AbstractFormEffects` and `AbstractFormReducerManager` classes and `FORM_FEATURE_KEY` token have been removed. Use `provideFormState` for the full setup, or the exported `createFormState`, `createFormFacade`, `provideFormFacade` and `createFormEffects` functions for custom setups. Replace facade subclasses with a `FormFacade` type and an `InjectionToken`, as shown below.

Example:

## Option 1 - Full state

https://github.com/allanartuso/ngdux/tree/master/libs/demo/data-access/properties/src/lib/%2Bstate/property

### State

```
import { InjectionToken } from '@angular/core';
import { CreateUserDto, UserDto } from '@demo/demo/data-model/users';
import { NotificationService } from '@demo/shared/common/util-notification';
import { ErrorDto } from '@ngdux/data-model-common';
import { FormFacade, provideFormState } from '@ngdux/form';
import { UserService } from './services/user.service';

export const USER_DEFAULT_FEATURE_KEY = 'user';

export type UserFormFacade = FormFacade<UserDto, ErrorDto, CreateUserDto>;
export const UserFormFacade = new InjectionToken<UserFormFacade>('UserFormFacade');

// Passing a different feature key and facade token will create another state for this same feature, without copy and paste code
export function provideDemoDataAccessUserModule(
  featureKey: string = USER_DEFAULT_FEATURE_KEY,
  facadeToken: InjectionToken<UserFormFacade> = UserFormFacade,
) {
  return provideFormState(featureKey, facadeToken, UserService, NotificationService);
}
```

## Option 2 - Separated creators for actions, reducer and selectors

### State

```
import { AbstractType, EnvironmentProviders, inject, InjectionToken, Provider } from '@angular/core';
import { FormNotificationService, FormService } from '@ngdux/data-model-common';
import { provideEffects } from '@ngrx/effects';
import { Action, createFeatureSelector, provideState, Store } from '@ngrx/store';
import { FormFacade, FormState } from '../models/form.model';
import { createFormActions } from './form-actions';
import { createFormEffects } from './form-effects';
import { createFormFacade } from './form-facade';
import { createFormReducer } from './form-reducer';
import { createFormSelectors } from './form-selectors';

export function provideFormState<DTO, ERROR, CREATE_DTO = DTO>(
  featureKey: string,
  facadeToken: InjectionToken<FormFacade<DTO, ERROR, CREATE_DTO>>,
  service: AbstractType<FormService<DTO, CREATE_DTO>>,
  notificationService: AbstractType<FormNotificationService<ERROR>>,
): (Provider | EnvironmentProviders)[] {
  const actions = {
    ...createFormActions<DTO, ERROR, CREATE_DTO>(featureKey),
    // Custom actions can be added here
  };
  const formReducer = createFormReducer(actions, [
    // Custom on(...) handlers can be added here
  ]);
  const getState = createFeatureSelector<FormState<DTO, ERROR>>(featureKey);
  const selectors = {
    ...createFormSelectors(getState),
    // Custom selectors can be added here
  };

  const reducer = (state: FormState<DTO, ERROR>, action: Action): FormState<DTO, ERROR> => formReducer(state, action);

  return [
    provideState(featureKey, reducer),
    {
      provide: facadeToken,
      useFactory: () => ({
        ...createFormFacade(actions, selectors, inject(Store)),
        // Custom facade properties and methods can be added here
      }),
    },
    provideEffects([
      createFormEffects(
        actions,
        () => inject(service),
        () => inject(notificationService),
      ),
      // custom effects can be added here
    ]),
    service as Provider,
    notificationService as Provider,
  ];
}

```

## Option 3 - One state per key, created at runtime

Use `provideKeyedFormState` when the number of states is only known at runtime, for example one form per tab or
dialog the user opens. `get(key)` returns the facade of the state with the feature key `${featureName}.${key}`,
registering its reducer and effects on first use.

```
import { InjectionToken } from '@angular/core';
import { KeyedFormStates, provideKeyedFormState } from '@ngdux/form';

export type UserFormStates = KeyedFormStates<UserDto, ErrorDto, CreateUserDto>;
export const UserFormStates = new InjectionToken<UserFormStates>('UserFormStates');

// Route, component or application providers
providers: [provideKeyedFormState('user', UserFormStates, UserService, NotificationService)];

// Component
export class UserTabComponent {
  private readonly states = inject(UserFormStates);
  readonly userId = input.required<string>();
  readonly facade = computed(() => this.states.get(this.userId()));
}
```

- Components that inject the same token share the states. A key's state lives until `remove(key)` or until the injector
  that provides the token is destroyed; the next `get(key)` then starts from the initial state. Provide the token higher
  (for example in the root) to share the states more widely or keep them longer.
- Services and other dependencies of the effects are resolved in the injector that provides the token.
- For custom states, use `provideKeyedStates` or `createKeyedStates` from `@ngdux/store-common` with a factory that
  returns the reducer, the effects records and the facade for a feature key.

## Extending the state

Add your own properties to the form state: declare the extended state, type the custom handlers with it and pass
the initial values of the added properties (required, and type-checked against the extended state).
`createFormReducer` infers the state from the handlers, so no cast is needed; the ngdux handlers keep the added properties and `reset` restores their initial values.

```ts
interface UserFormState extends FormState<User, string> {
  checked: boolean;
}

const actions = {
  ...createFormActions<User, string>(featureKey),
  checkSuccess: createAction(`[${featureKey} API] Check success`),
};
const handlers: ReducerTypes<UserFormState, ActionCreator[]>[] = [
  on(actions.checkSuccess, state => ({ ...state, checked: true })),
];
const reducer = createFormReducer(actions, handlers, { checked: false }); // ActionReducer<UserFormState>
```

## Service

```
import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { FormService } from '@ngdux/form';
import { User, USERS_RESOURCE_BASE_PATH } from '../models';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class UserService implements FormService<User> {
  constructor(private httpClient: HttpClient) {}

  loadResource(id: string): Observable<User> {
    return this.httpClient.get<User>(`${USERS_RESOURCE_BASE_PATH}/${id}`);
  }

  createResource(user: User): Observable<User> {
    return this.httpClient.post<User>(USERS_RESOURCE_BASE_PATH, user);
  }

  saveResource(user: User): Observable<User> {
    return this.httpClient.put<User>(`${USERS_RESOURCE_BASE_PATH}/${user.id}`, user);
  }

  deleteResource(id: string): Observable<User> {
    return this.httpClient.delete<User>(`${USERS_RESOURCE_BASE_PATH}/${id}`);
  }
}

```

## Notification Service

```
import { Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FormNotificationService } from '@demo/ngdux/util/store/form';
import { Error } from '.../models';

@Injectable({
  providedIn: 'root'
})
export class FormNotificationService implements FormNotificationService<Error> {
  constructor(private readonly snackBar: MatSnackBar) {}

  onFormErrors(errors: Error): void {
    this.snackBar.open(errors.message);
  }

  onFormDelete(id: string): void {
    this.snackBar.open(`Resource ${id} has been deleted.`);
  }
}
```
