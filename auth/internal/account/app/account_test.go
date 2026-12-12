package app_test

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/account/adapters/postgres"
	accountapp "github.com/elsayed85/sayedstack-auth/internal/account/app"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database/pgtest"
)

var t0 = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

type fakeUsers struct {
	mu         sync.Mutex
	users      map[uuid.UUID]accountapp.UserView
	failDelete bool
}

func (f *fakeUsers) Get(_ context.Context, id uuid.UUID) (accountapp.UserView, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	u, ok := f.users[id]
	if !ok {
		return accountapp.UserView{}, accountapp.ErrUserGone
	}
	return u, nil
}

func (f *fakeUsers) Delete(_ context.Context, id uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.failDelete {
		return errors.New("db down")
	}
	if _, ok := f.users[id]; !ok {
		return accountapp.ErrUserGone
	}
	delete(f.users, id)
	return nil
}

type fakeGrants struct {
	mu         sync.Mutex
	revoked    []uuid.UUID
	failRevoke bool
}

func (*fakeGrants) ActiveSignIns(_ context.Context, _ uuid.UUID) ([]accountapp.SignIn, error) {
	return []accountapp.SignIn{{ClientID: "web", Since: t0.Add(-time.Hour)}}, nil
}

func (f *fakeGrants) RevokeAll(_ context.Context, id uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.failRevoke {
		return errors.New("db down")
	}
	f.revoked = append(f.revoked, id)
	return nil
}

type call struct {
	url string
	sub uuid.UUID
}

type fakeHooks struct {
	mu      sync.Mutex
	deletes []call
	fail    map[string]bool
	exports map[string]json.RawMessage
}

func (f *fakeHooks) DeleteUser(_ context.Context, url string, sub uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.deletes = append(f.deletes, call{url, sub})
	if f.fail[url] {
		return errors.New("status 503")
	}
	return nil
}

func (f *fakeHooks) ExportUser(_ context.Context, url string, sub uuid.UUID) (json.RawMessage, error) {
	if f.fail[url] {
		return nil, errors.New("status 503")
	}
	return f.exports[url], nil
}

type fixture struct {
	svc    *accountapp.Account
	worker *accountapp.DeletionWorker
	users  *fakeUsers
	grants *fakeGrants
	hooks  *fakeHooks
	jobs   *postgres.JobStore
	clock  *clock.Fake
	tx     *database.Transactor
	userID uuid.UUID
}

const (
	contentDelete = "http://content:8000/internal/v1/user-deletions"
	statsDelete   = "http://stats:8000/internal/v1/user-deletions"
	contentExport = "http://content:8000/internal/v1/users/{sub}/export"
)

func newFixture(t *testing.T) *fixture {
	pool := pgtest.New(t)
	id := uuid.Must(uuid.NewV7())
	f := &fixture{
		users: &fakeUsers{users: map[uuid.UUID]accountapp.UserView{id: {
			ID: id, Role: "member", Login: "ada", Name: "Ada", Picture: "https://a/1", CreatedAt: t0, UpdatedAt: t0,
		}}},
		grants: &fakeGrants{},
		hooks:  &fakeHooks{fail: map[string]bool{}, exports: map[string]json.RawMessage{contentExport: json.RawMessage(`{"questions":[]}`)}},
		jobs:   postgres.NewJobStore(pool),
		clock:  clock.NewFake(t0),
		tx:     database.NewTransactor(pool),
		userID: id,
	}
	deps := accountapp.Deps{
		Users: f.users, Grants: f.grants, Jobs: f.jobs, Hooks: f.hooks,
		Tx: f.tx, Clock: f.clock,
		DeletionHooks: map[string]string{"content": contentDelete, "stats": statsDelete},
		ExportHooks:   map[string]string{"content": contentExport},
		Random:        func() float64 { return 0.5 },
	}
	f.svc = accountapp.NewAccount(deps)
	f.worker = accountapp.NewDeletionWorker(deps)
	return f
}

func TestMe_ReturnsProfile(t *testing.T) {
	f := newFixture(t)
	me, err := f.svc.Me(context.Background(), f.userID)
	require.NoError(t, err)
	require.Equal(t, "ada", me.Login)
	require.Equal(t, "member", me.Role)
}

func TestMe_DeletedUserIsGone(t *testing.T) {
	f := newFixture(t)
	_, err := f.svc.Me(context.Background(), uuid.Must(uuid.NewV7()))
	require.ErrorIs(t, err, accountapp.ErrUserGone)
}

func TestDelete_RemovesUserAndEnqueuesOneJobPerHook(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	require.NoError(t, f.svc.Delete(ctx, f.userID))
	_, err := f.svc.Me(ctx, f.userID)
	require.ErrorIs(t, err, accountapp.ErrUserGone)

	jobs, err := f.jobs.List(ctx, f.userID)
	require.NoError(t, err)
	require.Len(t, jobs, 2)
	require.Equal(t, "content", jobs[0].Hook)
	require.Equal(t, "stats", jobs[1].Hook)
	require.Equal(t, t0, jobs[0].NextAttemptAt)
	require.Nil(t, jobs[0].DoneAt)
	require.Equal(t, []uuid.UUID{f.userID}, f.grants.revoked, "sessions and tokens are revoked explicitly, not only by cascade")
}

func TestDelete_RevokeFailureKeepsTheAccount(t *testing.T) {
	f := newFixture(t)
	f.grants.failRevoke = true
	require.Error(t, f.svc.Delete(context.Background(), f.userID))
	_, err := f.svc.Me(context.Background(), f.userID)
	require.NoError(t, err)
}

func TestDelete_FailureEnqueuesNothing(t *testing.T) {
	f := newFixture(t)
	f.users.failDelete = true
	require.Error(t, f.svc.Delete(context.Background(), f.userID))
	jobs, err := f.jobs.List(context.Background(), f.userID)
	require.NoError(t, err)
	require.Empty(t, jobs)
}

func TestDelete_UnknownUser(t *testing.T) {
	f := newFixture(t)
	require.ErrorIs(t, f.svc.Delete(context.Background(), uuid.Must(uuid.NewV7())), accountapp.ErrUserGone)
}

func TestWorker_DeliversDueJobs(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	require.NoError(t, f.svc.Delete(ctx, f.userID))

	n, err := f.worker.RunOnce(ctx)
	require.NoError(t, err)
	require.Equal(t, 2, n)
	require.ElementsMatch(t, []call{{contentDelete, f.userID}, {statsDelete, f.userID}}, f.hooks.deletes)

	jobs, _ := f.jobs.List(ctx, f.userID)
	for _, j := range jobs {
		require.NotNil(t, j.DoneAt)
	}
	n, err = f.worker.RunOnce(ctx)
	require.NoError(t, err)
	require.Zero(t, n, "done jobs are not delivered again")
}

func TestWorker_FailureSchedulesRetryAndKeepsJob(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	f.hooks.fail[contentDelete] = true
	require.NoError(t, f.svc.Delete(ctx, f.userID))

	_, err := f.worker.RunOnce(ctx)
	require.NoError(t, err)
	jobs, _ := f.jobs.List(ctx, f.userID)
	content := jobs[0]
	require.Nil(t, content.DoneAt)
	require.Equal(t, 1, content.Attempts)
	require.Equal(t, t0.Add(time.Minute), content.NextAttemptAt)
	require.Equal(t, "status 503", content.LastError)

	f.hooks.deletes = nil
	_, err = f.worker.RunOnce(ctx)
	require.NoError(t, err)
	require.Empty(t, f.hooks.deletes, "not due yet")

	f.hooks.fail[contentDelete] = false
	f.clock.Advance(time.Minute)
	n, err := f.worker.RunOnce(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, n)
	jobs, _ = f.jobs.List(ctx, f.userID)
	require.NotNil(t, jobs[0].DoneAt)
}

func TestWorker_UnconfiguredHookIsRetriedLater(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	require.NoError(t, f.svc.Delete(ctx, f.userID))
	// A new worker whose configuration no longer lists "stats".
	w := accountapp.NewDeletionWorker(accountapp.Deps{
		Jobs: f.jobs, Hooks: f.hooks, Tx: f.tx, Clock: f.clock,
		DeletionHooks: map[string]string{"content": contentDelete}, Random: func() float64 { return 0.5 },
	})
	_, err := w.RunOnce(ctx)
	require.NoError(t, err)
	jobs, _ := f.jobs.List(ctx, f.userID)
	require.NotNil(t, jobs[0].DoneAt)
	require.Nil(t, jobs[1].DoneAt)
	require.Contains(t, jobs[1].LastError, "not configured")
}

func TestExport_IncludesProfileSignInsAndHookData(t *testing.T) {
	f := newFixture(t)
	doc, err := f.svc.Export(context.Background(), f.userID)
	require.NoError(t, err)
	require.Equal(t, "ada", doc.Account.Login)
	require.Len(t, doc.SignIns, 1)
	require.JSONEq(t, `{"questions":[]}`, string(doc.Services["content"]))
	require.Equal(t, t0, doc.ExportedAt)
}

func TestExport_FailsWhenAHookFails(t *testing.T) {
	f := newFixture(t)
	f.hooks.fail[contentExport] = true
	_, err := f.svc.Export(context.Background(), f.userID)
	require.ErrorIs(t, err, accountapp.ErrExportIncomplete)
}
