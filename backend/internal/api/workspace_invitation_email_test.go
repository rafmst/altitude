package api

import (
	"strings"
	"testing"
)

func TestWorkspaceInvitationEmailContent(t *testing.T) {
	plain, html, err := workspaceInvitationContent(
		"https://altitude.example.test/app?theme=dark",
		"Product <Design>",
		" Riley & Sam ",
		"cid:altitude-logo@altitude",
	)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(plain, "Riley & Sam") || !strings.Contains(plain, "https://altitude.example.test/app?invitations=1&theme=dark") {
		t.Fatal("plain-text invitation is missing the inviter or review link")
	}
	for _, expected := range []string{
		`src="cid:altitude-logo@altitude"`,
		`href="https://altitude.example.test/app?invitations=1&amp;theme=dark"`,
		"Product &lt;Design&gt;",
		"Riley &amp; Sam",
		"Review invitation",
	} {
		if !strings.Contains(html, expected) {
			t.Fatalf("HTML invitation is missing %q", expected)
		}
	}
}
