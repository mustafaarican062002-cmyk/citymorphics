# go.mod needs Go 1.26; hostlab has golang:1.25 cached and little disk, so fetch the 1.26 toolchain (~75 MB)
# instead of pulling a new ~850 MB image.
FROM golang:1.25 AS build
ENV GOTOOLCHAIN=auto
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /citymorphics-api .

FROM gcr.io/distroless/static:nonroot
COPY --from=build /citymorphics-api /citymorphics-api
USER nonroot:nonroot
ENTRYPOINT ["/citymorphics-api"]
