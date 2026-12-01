package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"time"
)

var brevoHTTPClient = &http.Client{
	Timeout: 10 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

func sendBrevoEmail(ctx context.Context, endpoint, key, from, recipient, subject, plain, html string) error {
	sender, senderErr := mail.ParseAddress(from)
	to, toErr := mail.ParseAddress(recipient)
	if senderErr != nil || sender.Address != from || toErr != nil || to.Address != recipient {
		return errors.New("invalid Brevo sender or recipient address")
	}

	payload := object{
		"sender":      object{"name": "Altitude", "email": from},
		"to":          []object{{"email": recipient}},
		"subject":     subject,
		"textContent": plain,
	}
	if html != "" {
		payload["htmlContent"] = html
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("api-key", key)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	res, err := brevoHTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		// The provider's response can contain recipient information.
		return fmt.Errorf("Brevo returned HTTP %d", res.StatusCode)
	}
	return nil
}
