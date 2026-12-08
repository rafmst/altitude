package main

import (
	"testing"
	"time"
)

func TestNextCleanupMidnightAcrossDaylightSaving(t *testing.T) {
	zone, err := time.LoadLocation("Europe/Oslo")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		date time.Time
		want time.Duration
	}{
		{"spring forward", time.Date(2026, time.March, 29, 0, 0, 0, 0, zone), 23 * time.Hour},
		{"fall back", time.Date(2026, time.October, 25, 0, 0, 0, 0, zone), 25 * time.Hour},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := nextCleanupMidnight(tc.date, zone)
			if got.Hour() != 0 || got.Sub(tc.date) != tc.want {
				t.Fatalf("next midnight was %v, want %v after %v", got, tc.want, tc.date)
			}
		})
	}
}
